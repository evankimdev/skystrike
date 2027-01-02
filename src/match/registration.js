// Keep the signaling identity independent of the aircraft and data channels.
// PeerJS reconnect reuses both the original peer ID and its registration token.
export function registration(peer, { log, status, fail, online, connected }) {
  let registered = false,
    stopped = false,
    retry,
    watchdog,
    tries = 0
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  let lastTick = Date.now()
  function schedule() {
    clearTimeout(watchdog)
    clearTimeout(retry)
    if (stopped || !registered) return
    log('signaling-offline')
    online(false)
    status('Signaling interrupted. Restoring the same room…')
    if (!navigator.onLine) return
    retry = setTimeout(reconnect, Math.min(6000, 600 * 2 ** Math.min(tries, 4)))
  }
  function reconnect() {
    if (
      stopped ||
      !registered ||
      !navigator.onLine ||
      !peer.disconnected ||
      peer.destroyed
    )
      return
    clearTimeout(retry)
    if (++tries > 6 && !connected())
      return fail('Signaling could not reconnect. Create or join a room again.')
    log('signaling-retry', tries)
    // A half-open socket will otherwise prevent PeerJS from trying again.
    watchdog = setTimeout(() => {
      if (!stopped && !peer.open && !peer.disconnected) {
        log('registration-stalled')
        peer.disconnect()
      }
    }, 8000)
    peer.reconnect()
  }
  function renew() {
    if (stopped || !registered || peer.destroyed) return
    lastTick = Date.now()
    if (peer.open) peer.disconnect()
    if (peer.disconnected) reconnect()
  }
  function check() {
    const now = Date.now()
    // Sleep and background suspension can leave a stale open socket after
    // the server has stopped receiving PeerJS heartbeats.
    const gap = now - lastTick
    lastTick = now
    if (gap > 15000) {
      log('wake-after-gap', Math.round(gap / 1000))
      renew()
    }
  }
  const clock = setInterval(check, 4000)
  window.addEventListener('online', renew, options)
  window.addEventListener(
    'offline',
    () => {
      if (stopped || !registered) return
      if (peer.open) peer.disconnect()
      status('Network offline. Waiting to reconnect…')
    },
    options,
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden) check()
    },
    options,
  )
  peer.on('disconnected', schedule)
  return {
    opened() {
      clearTimeout(watchdog)
      clearTimeout(retry)
      registered = true
      tries = 0
      lastTick = Date.now()
      online(true)
    },
    renew,
    stop() {
      stopped = true
      listeners.abort()
      clearInterval(clock)
      clearTimeout(watchdog)
      clearTimeout(retry)
    },
  }
}
