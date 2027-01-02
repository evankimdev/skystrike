// Build variables are public. Only the credential issuer holds a TURN secret.
export async function iceConfig(endpoint, log) {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ]
  if (!endpoint) {
    log('relay-unconfigured')
    return { iceServers }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4000)
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:' || url.username || url.password || url.search)
      throw Error()
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    if (!response.ok) throw Error()
    const data = await response.json()
    const relays = []
    for (const { urls, username, credential } of [data.iceServers].flat()) {
      const valid = [urls]
        .flat()
        .filter(
          (u) =>
            typeof u === 'string' &&
            /^turns?:[\w.-]+(:\d+)?(\?transport=(tcp|udp))?$/.test(u),
        )
      if (
        valid.length &&
        typeof username === 'string' &&
        username &&
        typeof credential === 'string' &&
        credential
      )
        relays.push({ urls: valid, username, credential })
    }
    if (!relays.length) throw Error()
    iceServers.push(...relays)
    log('relay-configured')
  } catch {
    log('relay-credentials-unavailable')
  } finally {
    clearTimeout(timer)
  }
  return { iceServers }
}

export function observeIce(pc, log) {
  const info = { answer: false, relay: false, types: new Set() }
  if (!pc) return info
  function state() {
    if (pc.remoteDescription && !info.answer) {
      info.answer = true
      log('remote-' + pc.remoteDescription.type)
    }
  }
  state()
  pc.addEventListener('signalingstatechange', state)
  pc.addEventListener('icecandidate', ({ candidate: c }) => {
    if (!c) return log('gathered', [...info.types].join(',') || 'none')
    info.types.add(c.type)
    if (c.type === 'relay') info.relay = true
  })
  pc.addEventListener('icecandidateerror', (e) =>
    log('ice-error', e.url?.split(':')[0], e.errorCode),
  )
  pc.addEventListener('iceconnectionstatechange', () => {
    log('ice', pc.iceConnectionState)
    if (!['connected', 'completed'].includes(pc.iceConnectionState)) return
    pc.getStats()
      .then((stats) => {
        for (const s of stats.values())
          if (
            s.type === 'candidate-pair' &&
            s.nominated &&
            s.state === 'succeeded'
          ) {
            const local = stats.get(s.localCandidateId)
            log(
              'route',
              local?.candidateType,
              stats.get(s.remoteCandidateId)?.candidateType,
              local?.protocol,
            )
          }
      })
      .catch(() => {})
  })
  return info
}
