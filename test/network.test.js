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
