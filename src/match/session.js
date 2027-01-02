import { controllerUI } from './controller.js'
import { mergeControls } from '../gamepad.js'
import { stickLook } from '../look.js'
import { taperStart } from '../airspace.js'
import { room } from './room.js'
import { randomCode, roomCode } from './invitation.js'
import {
  begin,
  drop,
  applyInput,
  snapshot,
  receive,
  smooth,
  duration,
  nameOf,
  standings,
} from './round.js'
import './style.css'

export function session(game, sound, bots, chase, controls) {
  const pool = game.actors.slice()
  const layer = document.createElement('section')
  layer.id = 'match'
  layer.innerHTML = `
 <div id="lobby"><section class="brief">
 <div class="brand"><svg width="41" height="26" viewBox="0 0 48 30" fill="currentColor"><path d="M0 1h17l7 10 7-10h17L24 29z"/><path d="M0 13l14 6 6 10zM48 13l-14 6-6 10z"/></svg> SKYSTRIKE</div>
 <h1>Free-for-all</h1><p id="notice" role="status"></p>
 <div id="home"><button id="retry" hidden>Retry connection</button><button id="create">Create private room</button>
 <form id="join"><input aria-label="Room code" placeholder="ROOM CODE" maxlength="512" required autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false"><button>Join</button></form>
 <button id="practice" class="secondary">Offline practice</button></div>
 <div id="roster" hidden><button id="copy" class="secondary"></button><pre id="players"></pre>
 <button id="start">Start match</button><button id="leave" class="secondary">Leave room</button></div>
 <details id="diagnostics">
 <summary>Connection diagnostics</summary>
 <p id="networkState" role="status">No active connection</p>
 <pre id="trace" tabindex="0" aria-label="Recent connection stages"></pre>
 <button id="refreshSignal" class="secondary" hidden>Refresh registration</button>
 <button id="copyTrace" class="secondary">Copy diagnostics</button>
 </details>
 <small>SPACE  Guns　 M  Missile　 F  Flares<br>TAB  Scores　 L  Leave match</small>
 </section></div>
 <div id="inflight" hidden><div id="linkStatus" role="status" hidden></div><div id="altitudeLimit" hidden>ALTITUDE LIMIT</div><div id="clock"></div><div id="warning" hidden>MISSILE INCOMING</div>
 <div id="counter">F   FLARES   <span></span></div>
 <pre id="board" hidden></pre></div>`
  document.body.append(layer)
  const el = (id) => layer.querySelector('#' + id)
  const field = layer.querySelector('input')
  const hint = layer.querySelector('#counter span')
  const trace = []
  let registered = false,
    relay = 'Checking relay'
  function showState() {
    el('networkState').textContent =
      (hosting ? 'Host' : 'Guest') +
      ' · ' +
      (registered ? 'Signaling registered' : 'Signaling offline') +
      ' · ' +
      relay
    el('copy').disabled = hosting && !registered
    el('refreshSignal').hidden =
      !hosting || phase !== 'room' || slots.length > 1
  }
  function record(role, stage, ...parts) {
    if (stage === 'relay-configured') relay = 'TURN credentials loaded'
    if (stage === 'direct-only' || stage === 'relay-unconfigured')
      relay = 'Direct only'
    if (stage === 'relay-credentials-unavailable')
      relay = 'TURN settings unavailable'
    const line = [
      new Date().toISOString().slice(11, 19),
      role,
      stage,
      ...parts,
    ].join(' ')
    trace.push(line)
    if (trace.length > 60) trace.shift()
    el('trace').textContent = trace.slice(-14).join('\n')
    el('trace').scrollTop = el('trace').scrollHeight
    el('copyTrace').textContent = 'Copy diagnostics'
    showState()
  }
  el('copyTrace').onclick = async () => {
    try {
      await navigator.clipboard.writeText(trace.join('\n'))
      el('copyTrace').textContent = 'Copied'
    } catch {
      el('copyTrace').textContent = 'Select and copy the log above'
    }
  }
  el('refreshSignal').onclick = () => network?.renew()
  function invitation() {
    const next = roomCode(location.hash)
    field.value = next
    if (phase === 'connecting' && !hosting && next && next !== code) home()
    if (phase !== 'home') return
    el('retry').hidden = true
    if (location.hash)
      status(
        next
          ? 'Invitation loaded. Press Join.'
          : 'Invalid invitation. Enter a fresh room code.',
      )
  }
  window.addEventListener('hashchange', invitation)
  let phase = 'home',
    network,
    offline = false,
    hosting = false,
    local = 0,
    slots = [],
    code = '',
    time = 0
  const waiting = new Set()
  let retryHost, roundSeed, resumeCode, resumeToken
  function status(message) {
    const inGame = phase === 'play'
    el('linkStatus').hidden = !inGame || !message
    if (inGame) el('linkStatus').textContent = message
    else if (message) el('notice').textContent = message
    else if (phase === 'room')
      el('notice').textContent = hosting
        ? 'Share the code with up to three pilots.'
        : 'Waiting for host to start…'
  }
  let lastState = 0,
    sendIn = 0,
    events = [],
    attempt = 0,
    lastBoard = '',
    endAt = 0
  const renderEvent = game.event
  game.event = (kind, pos, a) => {
    renderEvent(kind, pos, a)
    if (hosting && network && phase === 'play')
      events.push([kind, pos.toArray(), a.slot])
  }
  let pausedAt = 0,
    keyBoard = false
  const ui = controllerUI(
    layer,
    () => menu(false),
    () => home(),
  )
  function menu(open) {
    if (open === !!chase.menuOpen) return
    if (offline) {
      if (open) pausedAt = performance.now()
      else endAt += performance.now() - pausedAt
    }
    chase.menuOpen = open
    ui.show(open, offline)
    sound.clear()
    keyBoard = false
    el('board').hidden = true
  }
  function screen(next, message) {
    menu(false)
    keyBoard = false
    chase.keyBack = false
    phase = next
    const playing = phase === 'play'
    document.body.classList.toggle('briefing', !playing)
    el('lobby').hidden = playing
    el('inflight').hidden = !playing
    el('home').hidden = phase !== 'home'
    el('roster').hidden = playing || phase === 'home'
    el('notice').textContent = message
    layer.querySelector('h1').textContent =
      phase === 'end' ? 'Final standings' : 'Free-for-all'
    el('copy').hidden = offline || phase === 'connecting'
    el('leave').textContent = offline ? 'Back to lobby' : 'Leave room'
    el('start').hidden = (!hosting && !offline) || phase === 'connecting'
    el('start').disabled = !offline && (slots.length < 2 || waiting.size > 0)
    el('start').textContent = phase === 'end' ? 'Play again' : 'Start match'
    el('board').hidden = true
    document.activeElement?.blur()
    if (!playing) {
      document.exitPointerLock?.()
      chase.back = chase.cockpit = false
      chase.look.reset()
    }
    sound.clear()
  }
  function home(error) {
    if (!error && phase !== 'home' && location.hash === '#' + code)
      history.replaceState(history.state, '', location.href.split('#')[0])
    if (!error) resumeCode = undefined
    waiting.clear()
    el('linkStatus').hidden = true
    el('retry').hidden = !error
    attempt++
    network?.close()
    network = null
    offline = hosting = false
    slots = []
    local = 0
    registered = false
    el('refreshSignal').hidden = true
    el('networkState').textContent = error || 'No active connection'
    screen('home', error || '5 minutes  /  Unlimited lives  /  Most kills wins')
  }
  function roster() {
    if (!offline && phase === 'connecting')
      history.replaceState(
        history.state,
        '',
        location.href.split('#')[0] + '#' + code,
      )
    screen(
      'room',
      hosting
        ? 'Share the code with up to three pilots.'
        : 'Waiting for host to start…',
    )
    showState()
    el('copy').textContent = code + '   ·   Copy link'
    el('players').textContent = slots
      .map(
        (i) =>
          nameOf(i) +
          (i === 0 ? '   HOST' : '') +
          (i === local ? '   YOU' : '') +
          (waiting.has(i) ? '   RECONNECTING' : ''),
      )
      .join('\n')
  }
  function publish() {
    for (const i of slots)
      if (i) network.send(i, { type: 'room', local: i, slots })
    roster()
  }
  function board() {
    return (
      'PILOT             K    D\n' +
      standings(game)
        .map(
          (a) =>
            (a.name + (a.slot === local && !offline ? ' ◂' : '')).padEnd(16) +
            String(a.kills).padStart(3) +
            String(a.deaths).padStart(5),
        )
        .join('\n')
    )
  }
  function finish() {
    const sorted = standings(game)
    const winners = sorted.filter((a) => a.kills === sorted[0].kills)
    screen(
      'end',
      winners.length > 1
        ? 'Tie · ' + winners.map((a) => a.name).join(', ')
        : 'Winner · ' + sorted[0].name,
    )
    el('players').textContent = board()
  }
  function start(phaseSeed = Math.random() * 2 * Math.PI) {
    if (offline) slots = Array.from({ length: bots + 1 }, (_, i) => i)
    roundSeed = phaseSeed
    begin(game, pool, slots, local, offline, phaseSeed)
    chase.chase.initialized = false
    chase.look.reset()
    events = []
    sendIn = 0
    time = duration
    lastState = performance.now()
    endAt = lastState + duration * 1000
    el('clock').textContent = '05:00'
    el('board').textContent = lastBoard = board()
    el('warning').hidden = true
    el('inflight').style.visibility = 'hidden'
    screen('play', '')
    document.body.classList.add('awaiting-frame')
    if (hosting) network.broadcast({ type: 'start', slots, phaseSeed })
  }
  function message(slot, msg) {
    if (hosting) {
      if (msg.type === 'input' && phase === 'play') {
        const a = game.actors.find((a) => a.slot === slot)
        if (a) {
          applyInput(a, msg.keys)
          a.received = performance.now()
        }
      }
      return
    }
    if (msg.type === 'resume') {
      record('guest', 'resuming-slot', msg.local)
      local = msg.local
      slots = msg.slots
      start(msg.phaseSeed)
      message(slot, msg.state)
      return
    }
    if (msg.type === 'room') {
      if (
        !Array.isArray(msg.slots) ||
        msg.slots.length > 4 ||
        !msg.slots.includes(msg.local)
      )
        throw Error()
      local = msg.local
      slots = msg.slots
      roster()
    } else if (msg.type === 'start' && ['room', 'end'].includes(phase)) {
      if (!Number.isFinite(msg.phaseSeed)) throw Error()
      start(msg.phaseSeed)
    } else if (msg.type === 'drop') {
      slots = slots.filter((i) => i !== msg.slot)
      drop(game, msg.slot)
    } else if (msg.type === 'state' && phase === 'play') {
      if (time === duration) record('guest', 'first-snapshot')
      lastState = performance.now()
      time = msg.time
      receive(game, msg)
      if (time <= 0) finish()
    }
  }
  async function connect(host) {
    const id = ++attempt
    retryHost = host
    hosting = host
    offline = false
    local = 0
    slots = [0]
    code = host ? randomCode() : roomCode(field.value)
    if (!host && code) field.value = code
    registered = false
    relay = 'Checking relay'
    record(host ? 'host' : 'guest', code ? 'code-valid' : 'invalid-code')
    if (code !== resumeCode) {
      resumeCode = code
      resumeToken = crypto.randomUUID()
    }
    if (!code) return home('Enter the eight-character room code.')
    screen('connecting', 'Loading network settings…')
    el('players').textContent = ''
    try {
      const channel = await room(code, host, {
        token: resumeToken,
        trace: record,
        online(value) {
          registered = value
          showState()
        },
        current: () => attempt === id,
        status,
        wait(i) {
          waiting.add(i)
          if (phase === 'room') roster()
          el('start').disabled = true
          status(nameOf(i) + ' disconnected. Holding slot for 20 seconds…')
        },
        resume(i) {
          waiting.delete(i)
          if (phase === 'play') {
            network.send(i, {
              type: 'resume',
              local: i,
              slots,
              phaseSeed: roundSeed,
              state: snapshot(game, time, []),
            })
          } else publish()
        },
        available: () => phase === 'room' || phase === 'end',
        ready: roster,
        fail: home,
        data: message,
        join(i) {
          slots.push(i)
          publish()
        },
        leave(i) {
          waiting.delete(i)
          if (!waiting.size) status('')
          slots = slots.filter((s) => s !== i)
          if (phase === 'play') {
            drop(game, i)
            network.broadcast({ type: 'drop', slot: i })
            if (slots.length === 1) {
              roster()
              el('notice').textContent =
                'Other pilots disconnected. Waiting for players.'
            }
          } else publish()
        },
      })
      if (attempt === id) network = channel
      else channel?.close()
    } catch {
      if (attempt === id) home('Signaling unavailable. Retry or fly offline.')
    }
  }
  el('retry').onclick = () => connect(retryHost)
  el('create').onclick = () => connect(true)
  el('join').onsubmit = (e) => {
    e.preventDefault()
    connect(false)
  }
  el('leave').onclick = () => home()
  el('practice').onclick = () => {
    offline = true
    start()
  }
  el('start').onclick = () => start()
  el('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(
        location.href.split('#')[0] + '#' + code,
      )
      el('copy').textContent = code + '   ·   Copied'
    } catch {
      el('notice').textContent = 'Share the code shown below.'
    }
  }
  window.addEventListener('keydown', (e) => {
    if (phase !== 'play') return
    if (chase.menuOpen) {
      if (e.code === 'Escape') menu(false)
      return
    }
    if (e.code === 'Tab') {
      e.preventDefault()
      keyBoard = true
    }
    if (e.code === 'KeyL' && !e.repeat) home()
  })
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Tab') keyBoard = false
  })
  window.addEventListener('blur', () => (keyBoard = false))
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted && (network || phase === 'connecting')) home()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) network?.renew()
  })
  home()
  invitation()
  function update(dt) {
    const playing = phase === 'play'
    const wasOpen = chase.menuOpen
    const pad = ui.read(playing)
    if (!playing || phase !== 'play') return
    if (pad?.menu) menu(!wasOpen)
    const now = performance.now(),
      input = sound.input
    if (chase.menuOpen || wasOpen) {
      sound.clear()
      Object.assign(input, { pitch: 0, yaw: 0, roll: 0, boost: false })
      if (offline) return
    } else {
      mergeControls(input, controls, sound.keyboardFire, pad)
      stickLook(chase, pad, dt)
      el('board').hidden = !(keyBoard || pad?.board)
      if (game.player.dead) {
        input.launch = false
        input.flare = 0
      }
    }
    sendIn -= dt
    if (hosting || offline) {
      for (const a of game.actors)
        if (a.human && a.id && now - a.received > 450) a.input = {}
      // Keep host flight advancing in background tabs with throttled timers.
      for (let elapsed = Math.min(dt, 1); elapsed > 0; elapsed -= 0.25)
        game.step(Math.min(0.25, elapsed), input)
      time = Math.max(0, (endAt - now) / 1000)
      if (hosting && (sendIn <= 0 || !time)) {
        network.broadcast(snapshot(game, time, events))
        events = []
        sendIn = 1 / 30
      }
      if (!time) return finish()
    } else {
      if (now - lastState > 9000) network.retryStaleState()
      if (now - lastState > 32000)
        return home('Host stopped sending game updates. Retry the room.')
      if (sendIn <= 0 || input.launch || input.flare) {
        network.send(0, {
          type: 'input',
          keys: [
            input.pitch,
            input.yaw,
            input.roll,
            input.boost,
            input.fire,
            !!input.launch,
            input.flare,
          ],
        })
        input.launch = false
        input.flare = 0
        sendIn = 1 / 40
      }
      smooth(game, dt)
    }
    document.body.classList.remove('awaiting-frame')
    el('inflight').style.visibility = ''
    el('altitudeLimit').hidden =
      !!game.player.dead || game.player.jet.position.y < taperStart
    const incoming = game.incoming()
    sound.warn(incoming)
    el('warning').hidden = !incoming
    const left = Math.ceil(time)
    const timer =
      String(Math.floor(left / 60)).padStart(2, '0') +
      ':' +
      String(left % 60).padStart(2, '0')
    if (el('clock').textContent !== timer) el('clock').textContent = timer
    const text = String(game.player.flares)
    if (hint.textContent !== text) hint.textContent = text
    if (!el('board').hidden) {
      const value = board()
      if (lastBoard !== value) el('board').textContent = lastBoard = value
    }
  }
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    hiddenAt = performance.now()
    if (document.hidden)
      Object.assign(sound.input, { pitch: 0, roll: 0, yaw: 0, boost: false })
  })
  setInterval(() => {
    if (!hosting || !document.hidden || phase !== 'play') return
    const now = performance.now()
    update((now - hiddenAt) / 1000)
    hiddenAt = now
  }, 50)
  return {
    update,
    get paused() {
      return offline && chase.menuOpen
    },
    get weatherTime() {
      return phase === 'play' ? duration - time : 0
    },
  }
}
