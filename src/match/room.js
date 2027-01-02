// PeerJS handles signaling and ICE. Ordered data channels carry game messages.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function randomCode() {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (x) => alphabet[x % 32],
  ).join('')
}
export async function room(code, hosting, handlers) {
  const { Peer } = await import('peerjs')
  const prefix = 'skystrike-ffa7-'
  const options = import.meta.env.VITE_SIGNAL_HOST
    ? {
        host: import.meta.env.VITE_SIGNAL_HOST,
        port: Number(import.meta.env.VITE_SIGNAL_PORT || 443),
        secure: location.protocol === 'https:',
        path: '/',
      }
    : {}
  const peer = new Peer(
    hosting ? prefix + code : prefix + crypto.randomUUID(),
    options,
  )
  const links = new Map()
  let closed = false
  const timer = setTimeout(() => fail('Room connection timed out.'), 16000)
  function close() {
    closed = true
    clearTimeout(timer)
    peer.destroy()
    links.clear()
  }
  function fail(message) {
    if (closed) return
    close()
    handlers.fail(message)
  }
  function send(slot, data) {
    const c = links.get(slot)
    if (!c?.open) return
    if (
      ((data.type === 'state' && data.time > 0) || data.type === 'input') &&
      c.dataChannel?.bufferedAmount > 64000
    )
      return
    c.send(data)
  }
  function broadcast(data) {
    for (const id of links.keys()) send(id, data)
  }
  function attach(c) {
    let slot
    c.on('open', () => {
      if (hosting) {
        slot = [1, 2, 3].find((i) => !links.has(i))
        if (!slot || !handlers.available()) {
          c.send({ type: 'reject' })
          setTimeout(() => c.close(), 500)
          return
        }
      } else slot = 0
      links.set(slot, c)
      clearTimeout(timer)
      if (hosting) handlers.join(slot)
    })
    c.on('data', (msg) => {
      if (closed || !msg || links.get(slot) !== c) return
      if (!hosting && msg.type === 'reject')
        return fail('Room full or already flying.')
      try {
        handlers.data(slot, msg)
      } catch {
        if (hosting) c.close()
        else fail('Invalid room data.')
      }
    })
    function lost() {
      if (closed) return
      if (!hosting) return fail('Host disconnected.')
      if (links.get(slot) !== c) return
      links.delete(slot)
      handlers.leave(slot)
    }
    c.on('close', lost)
    c.on('error', lost)
  }
  let opened = false
  peer.on('open', () => {
    if (opened) return
    opened = true
    if (hosting) {
      clearTimeout(timer)
      handlers.ready()
    } else
      attach(
        peer.connect(prefix + code, { reliable: true, serialization: 'json' }),
      )
  })
  peer.on('connection', (c) => (hosting ? attach(c) : c.close()))
  peer.on('error', (e) => {
    if (hosting && ['webrtc', 'peer-unavailable'].includes(e.type)) return
    fail(
      e.type === 'peer-unavailable'
        ? 'Room not found. Check the code.'
        : 'Connection failed (' + e.type + '). Retry or fly offline.',
    )
  })
  peer.on('disconnected', () => {
    if (!closed && !peer.destroyed) peer.reconnect()
  })
  return { close, send, broadcast }
}
