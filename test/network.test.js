import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../relay/worker.js'
import { iceConfig, observeIce } from '../src/match/ice.js'
import { randomCode } from '../src/match/room.js'

test('room codes are eight unambiguous characters', () => {
  for (let i = 0; i < 100; i++)
    assert.match(randomCode(), /^[A-HJ-NP-Z2-9]{8}$/)
})
test('no issuer, malformed response and credential errors preserve direct ICE', async (t) => {
  const calls = []
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ iceServers: [] }),
  )
  for (const endpoint of [
    undefined,
    'http://example.test',
    'https://example.test/ice?secret=1',
    'https://example.test/ice',
  ]) {
    const result = await iceConfig(endpoint, (...msg) => calls.push(msg))
    assert.ok(result.iceServers.every((s) => s.urls.startsWith('stun:')))
  }
  assert.equal(mock.mock.callCount(), 1)
  mock.mock.mockImplementation(async () => new Response(null, { status: 503 }))
  assert.equal(
    (await iceConfig('https://example.test/ice', () => {})).iceServers.length,
    2,
  )
  assert.doesNotMatch(JSON.stringify(calls), /secret/)
})
test('credential issuer enforces origin, allowlist and quota, returns only temporary TURN data', async (t) => {
  const origin = 'https://evankimdev.github.io'
  const req = new Request('https://relay.test/ice', {
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1' },
  })
  const env = {
    TURN_KEY_ID: 'test',
    TURN_KEY_API_TOKEN: 'test-only',
    ISSUANCE: { limit: async () => ({ success: true }) },
  }
  assert.equal((await worker.fetch(new Request(req.url), env)).status, 403)
  assert.equal(
    (await worker.fetch(req, { ...env, ALLOWED_IPS: '192.0.2.2' })).status,
    403,
  )
  assert.equal(
    (
      await worker.fetch(req, {
        ...env,
        ISSUANCE: { limit: async () => ({ success: false }) },
      })
    ).status,
    429,
  )
  const urls = [
    'turn:turn.test:3478?transport=udp',
    'turns:turn.test:443?transport=tcp',
  ]
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(JSON.parse(options.body).ttl, 3600)
    return Response.json({
      iceServers: { urls, username: 'short', credential: 'temporary' },
      secret: 'excluded',
    })
  })
  const response = await worker.fetch(req, env)
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.doesNotMatch(await response.clone().text(), /excluded|test-only/)
  mock.mock.mockImplementation(async () => response)
  const result = await iceConfig(req.url, () => {})
  assert.deepEqual(result.iceServers.at(-1).urls, urls)
})
test('diagnostics distinguish answer and relay while excluding candidate addresses', () => {
  const pc = new EventTarget(),
    logs = []
  const info = observeIce(pc, (...args) => logs.push(args))
  pc.remoteDescription = { type: 'answer' }
  pc.dispatchEvent(new Event('signalingstatechange'))
  pc.dispatchEvent(
    Object.assign(new Event('icecandidate'), {
      candidate: { type: 'relay', address: '192.0.2.1' },
    }),
  )
  pc.dispatchEvent(new Event('icecandidate'))
  assert.ok(info.relay && info.answer)
  assert.doesNotMatch(JSON.stringify(logs), /192\.0/)
})

import { roomCode } from '../src/match/invitation.js'
import { registration } from '../src/match/registration.js'
import { EventEmitter } from 'node:events'

test('hosts, typed codes, same-tab links and pasted invitations resolve identically', () => {
  for (let i = 0; i < 200; i++) {
    const id = randomCode()
    for (const s of [
      id,
      id.toLowerCase(),
      ' ' + id.slice(0, 4) + '-' + id.slice(4) + ' ',
      '#' + id,
      'https://evankimdev.github.io/skystrike/?quality=low#' + id,
      id.slice(0, 3) + '%20' + id.slice(3),
    ])
      assert.equal(roomCode(s), id)
  }
  for (const s of [
    '#',
    'ABCDEFGI',
    '01234567',
    'ABC123',
    'ABCDEFGH9',
    '%ZZ',
    'A#',
    'ABCDEFG!',
  ])
    assert.equal(roomCode(s), '')
})

test('registration restores the same peer on wake and retries stalled signaling, then stops cleanly', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'] })
  const old = Object.getOwnPropertyDescriptors(globalThis)
  for (const [key, value] of Object.entries({
    window: new EventTarget(),
    document: new EventTarget(),
    navigator: { onLine: true },
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (old[key]) Object.defineProperty(globalThis, key, old[key])
      else delete globalThis[key]
    })
  }
  const peer = new EventEmitter()
  let reconnects = 0
  peer.open = true
  peer.disconnect = () => {
    peer.disconnected = true
    peer.open = false
    peer.emit('disconnected')
  }
  peer.reconnect = () => {
    reconnects++
    peer.disconnected = false
  }
  const history = []
  const guard = registration(peer, {
    online: (value) => history.push(value),
    status: () => {},
    log: () => {},
    fail: assert.fail,
    connected: () => false,
  })
  guard.opened()
  t.mock.timers.setTime(21000)
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(reconnects, 1)
  assert.deepEqual(history, [true, false])
  t.mock.timers.tick(8000)
  t.mock.timers.tick(1200)
  assert.equal(reconnects, 2)
  peer.open = true
  guard.opened()
  peer.disconnect()
  guard.stop()
  t.mock.timers.tick(30000)
  window.dispatchEvent(new Event('online'))
  assert.equal(reconnects, 2)
})
