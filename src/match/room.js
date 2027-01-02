import { iceConfig, observeIce } from './ice.js'
import { registration } from './registration.js'
export { randomCode } from './invitation.js'
const prefix = 'skystrike-ffa7-'
const protocol = 3
export async function room(code, hosting, handlers) {
  const log = (...args) => {
    if (!handlers.current()) return
    const role = hosting ? 'host' : 'guest'
    console.info('[SKYSTRIKE net]', role, ...args)
    handlers.trace(role, ...args)
  }
  const endpoint = import.meta.env.VITE_TURN_ENDPOINT
  const [{ Peer }, config] = await Promise.all([
    import('peerjs'),
    iceConfig(endpoint, log),
  ])
  if (!handlers.current()) return
  if (new URLSearchParams(location.search).get('relay') === 'only') {
    if (config.iceServers.length <= 2) {
      handlers.fail('Relay test requires a working TURN credential endpoint.')
      return
    }
    config.iceTransportPolicy = 'relay'
  }
  const options = { config, secure: true, pingInterval: 4000 }
  if (import.meta.env.VITE_SIGNAL_HOST)
    Object.assign(options, {
      host: import.meta.env.VITE_SIGNAL_HOST,
      port: Number(import.meta.env.VITE_SIGNAL_PORT || 443),
      path: '/',
    })
  const relayReady = () => config.iceServers.some((s) => s.username)
  if (!relayReady()) log('direct-only')
  const hostId = prefix + code
  const id = hosting ? hostId : prefix + crypto.randomUUID()
  const peer = new Peer(id, options)
  // A private, in-memory resume token survives transport changes, not a reload.
  const token = handlers.token
  const seats = new Map(),
    pending = new Set()
  let closed = false,
    registered = false,
    current,
    retry,
    reachedHost = false,
    retries = 0
  let deadline = setTimeout(
    () =>
      fail(
        'Signaling server did not register this browser. Check HTTPS and WebSocket access.',
      ),
    10000,
  )
  const status = (message) => {
    if (!closed) handlers.status(message)
  }
  const signal = registration(peer, {
    log,
    status,
    fail,
    online: handlers.online,
    connected: () => [...seats.values()].some((s) => s.c?.open),
  })
  log('registering', options.host || 'PeerJS Cloud')
  status(hosting ? 'Registering room…' : 'Registering with signaling server…')
  const refresh = endpoint
    ? setInterval(
        async () => {
          const fresh = await iceConfig(endpoint, log)
          if (fresh.iceServers.length > 2) config.iceServers = fresh.iceServers
        },
        10 * 60 * 1000,
      )
    : null
  function close() {
    if (closed) return
    closed = true
    clearTimeout(deadline)
    clearTimeout(retry)
    signal.stop()
    clearInterval(heartbeat)
    clearInterval(refresh)
    for (const seat of seats.values()) {
      clearTimeout(seat.expiry)
      if (seat.c?.open) seat.c.send({ type: 'bye' })
    }
    for (const c of pending) clearTimeout(c.deadline)
    peer.destroy()
    seats.clear()
  }
  function fail(message) {
    if (closed) return
    log('failed', message)
    close()
    handlers.fail(message)
  }
  function send(slot, data) {
    const c = seats.get(slot)?.c
    if (!c?.open) return
    if (
      ((data.type === 'state' &&
        data.time > 0 &&
        !data.events.some(([kind]) => kind === 'flare')) ||
        (data.type === 'input' && !data.keys[6])) &&
      c.dataChannel?.bufferedAmount > 64000
    )
      return
    c.send(data)
  }
  function broadcast(data) {
    for (const id of seats.keys()) send(id, data)
  }
  function release(slot, seat) {
    if (closed || seats.get(slot) !== seat) return
    clearTimeout(seat.expiry)
    seats.delete(slot)
    log('slot-released', slot)
    handlers.leave(slot)
  }
  function dial() {
    if (closed || current || !peer.open) return
    clearTimeout(retry)
    log('lookup', retries + 1)
    status('Sending offer to the host · attempt ' + (retries + 1) + '/3')
    const c = peer.connect(hostId, {
      reliable: true,
      serialization: 'json',
    })
    if (!c) return fail('Unable to contact signaling server.')
    current = c
    attach(c)
  }
  function retryGuest(reason) {
    if (closed || retry) return
    if (++retries > 2) return fail(reason)
    log('retry', retries, reason)
    status(reason + ' Retrying ' + retries + '/2…')
    retry = setTimeout(() => {
      retry = null
      dial()
    }, 600 * retries)
  }
  function attach(c) {
    if (pending.size >= 12) return c.close()
    log(hosting ? 'offer-received' : 'offer-start')
    const ice = observeIce(c.peerConnection, (...args) => {
      log(...args)
      if (!hosting && current === c && args[0] === 'remote-answer') {
        reachedHost = true
        status('Host answered. Checking the WebRTC route…')
      }
    })
    // PeerJS EXPIRE has no connection ID. A delayed expiry can belong to
    // an earlier offer. Never cancel an answered or open channel with it.
    c.expired = () => {
      if (ice.answer || c.open) {
        log('late-expiry-ignored')
        return
      }
      if (retries) {
        log('unscoped-expiry', retries + 1)
        status(
          'Signaling reported an expired offer. Waiting for this attempt’s answer…',
        )
        return
      }
      lost(lookupFailure())
    }
    function lookupFailure() {
      if (!peer.open) return 'Signaling interrupted before the host answered.'
      return reachedHost
        ? 'The host answered earlier but is no longer responding. Check the host tab and signaling status.'
        : 'No host answer from signaling. Check the latest code and ask the host to refresh registration.'
    }
    let rejected = false,
      channelOpen = false
    function transportFailure() {
      if (channelOpen) return 'Data channel closed during room handshake.'
      if (!ice.answer) return lookupFailure()
      if (ice.relay) return 'WebRTC failed even with a relay candidate.'
      if (!relayReady())
        return endpoint
          ? 'Direct connection failed and relay settings could not load.'
          : 'Direct connection failed. No TURN relay is configured. Try another network.'
      return 'No WebRTC path. Check relay availability and network permissions.'
    }
    let slot,
      done = false,
      admitted = false
    pending.add(c)
    function lost(
      reason = 'Connection to host interrupted.',
      intentional = false,
    ) {
      if (done || closed) return
      done = true
      clearTimeout(c.deadline)
      pending.delete(c)
      if (!rejected) log('link-lost', slot, reason)
      const seat = seats.get(slot)
      if (seat?.c === c) {
        seat.c = null
        if (hosting) {
          if (intentional) release(slot, seat)
          else {
            handlers.wait(slot)
            seat.expiry = setTimeout(() => release(slot, seat), 20000)
          }
        }
      }
      if (!hosting && current === c) {
        current = null
        if (intentional) fail(reason)
        else retryGuest(reason)
      }
      c.close()
    }
    c.lost = lost
    c.deadline = setTimeout(() => {
      const why = transportFailure()
      log('negotiation-timeout', why)
      if (hosting) status('A pilot could not connect. ' + why)
      lost(why)
    }, 9000)
    function accepted() {
      clearTimeout(c.deadline)
      pending.delete(c)
      c.last = performance.now()
      admitted = true
      retries = 0
      log('handshake-complete', slot)
      status('')
    }
    function reject(reason) {
      rejected = true
      log('join-rejected', reason)
      c.send({ type: 'reject', reason })
      setTimeout(() => lost(), 400)
    }
    c.on('open', () => {
      if (closed || done) return
      channelOpen = true
      log('channel-open')
      clearTimeout(c.deadline)
      c.deadline = setTimeout(
        () => lost('Room handshake failed. Refresh both browsers.'),
        4000,
      )
      if (!hosting) {
        reachedHost = true
        status('Connected. Confirming pilot slot…')
        c.send({ type: 'hello', protocol, token })
      }
    })
    c.on('data', (msg) => {
      if (closed || done || !msg) return
      c.last = performance.now()
      if (!admitted) {
        if (hosting) {
          if (
            msg.type !== 'hello' ||
            msg.protocol !== protocol ||
            typeof msg.token !== 'string' ||
            msg.token.length !== 36
          )
            return reject('Refresh both browsers to use the same game version.')
          const existing = [...seats].find(([, s]) => s.token === msg.token)
          slot = existing?.[0] ?? [1, 2, 3].find((i) => !seats.has(i))
          if (!slot) return reject('Room full. Ask the host to free a slot.')
          if (!existing && !handlers.available())
            return reject('Match already in progress. Wait for the next round.')
          const seat = existing?.[1] ?? { token: msg.token }
          clearTimeout(seat.expiry)
          const old = seat.c
          seat.c = c
          seats.set(slot, seat)
          accepted()
          old?.close()
          c.send({ type: 'welcome', protocol })
          if (existing) handlers.resume(slot)
          else handlers.join(slot)
          return
        }
        if (msg.type === 'reject')
          return fail(msg.reason || 'Room full or already flying.')
        if (msg.type === 'welcome' && msg.protocol === protocol) {
          slot = 0
          return
        }
        if (slot !== 0 || !['room', 'resume'].includes(msg.type))
          return fail('Room version mismatch. Refresh both browsers.')
        seats.set(0, { c })
        accepted()
      }
      if (seats.get(slot)?.c !== c) return
      if (msg.type === 'bye')
        return lost(
          hosting ? 'Guest left the room.' : 'The host closed the room.',
          true,
        )
      if (msg.type === 'ping') return c.send({ type: 'pong' })
      if (msg.type === 'pong') return
      try {
        handlers.data(slot, msg)
      } catch {
        lost('Invalid room data. Refresh both browsers.', true)
      }
    })
    c.on('close', () => lost(admitted ? undefined : transportFailure()))
    c.on('error', () =>
      lost(admitted ? 'WebRTC data channel failed.' : transportFailure()),
    )
  }
  let lastBeat = performance.now()
  const heartbeat = setInterval(() => {
    const now = performance.now()
    const suspended = now - lastBeat > 11000
    lastBeat = now
    for (const seat of seats.values()) {
      const c = seat.c
      if (!c) continue
      if (suspended) c.last = now
      if (now - c.last > 11000) c.lost('Pilot connection stopped responding.')
      else if (c.open) c.send({ type: 'ping' })
    }
  }, 2500)
  peer.on('open', (registeredId) => {
    if (closed) return
    clearTimeout(deadline)
    if (registeredId !== id)
      return fail(
        'Signaling returned a different registration ID. Please retry.',
      )
    signal.opened()
    log(registered ? 'registration-restored' : 'registered')
    status('')
    if (hosting && !registered) handlers.ready()
    if (hosting && !seats.size && !relayReady())
      status(
        endpoint
          ? 'Room registered. Relay settings unavailable. Direct connections only.'
          : 'Room registered. Share the code. Direct connections only.',
      )
    registered = true
    if (!hosting && !current && !retry) dial()
  })
  peer.on('connection', (c) => (hosting && !closed ? attach(c) : c.close()))
  peer.on('error', (e) => {
    if (closed) return
    log('peer-error', e.type)
    if (e.type === 'peer-unavailable') {
      if (!hosting && !seats.get(0)?.c) current?.expired()
      return
    }
    if (e.type === 'webrtc') return
    if (
      registered &&
      [
        'unavailable-id',
        'network',
        'socket-error',
        'socket-closed',
        'server-error',
        'disconnected',
      ].includes(e.type)
    )
      return
    fail(
      e.type === 'unavailable-id'
        ? 'Room code already taken. Retry for a fresh code.'
        : 'Signaling failed (' + e.type + '). Check network access and retry.',
    )
  })
  return {
    close,
    renew: signal.renew,
    send,
    broadcast,
    retryStaleState() {
      if (!hosting && seats.get(0)?.c)
        current?.lost('Game updates stopped. Reconnecting…')
    },
  }
}
