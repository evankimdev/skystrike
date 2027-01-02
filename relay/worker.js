// Deploy separately. Never include the TURN key or token in the Pages build.
const origin = 'https://evankimdev.github.io'
export default {
  async fetch(request, env) {
    const ip = request.headers.get('CF-Connecting-IP')
    if (
      request.method !== 'GET' ||
      new URL(request.url).pathname !== '/ice' ||
      request.headers.get('Origin') !== origin ||
      !ip
    )
      return new Response(null, { status: 403 })
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Cache-Control': 'private, no-store',
      Vary: 'Origin',
    }
    if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN)
      return new Response(null, { status: 503, headers })
    const allowed = env.ALLOWED_IPS?.split(',').map((s) => s.trim())
    if (allowed?.length && !allowed.includes(ip))
      return new Response(null, { status: 403, headers })
    if (!(await env.ISSUANCE.limit({ key: ip })).success)
      return new Response(null, { status: 429, headers })
    const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`
    const result = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: 3600 }),
    })
    if (!result.ok) return new Response(null, { status: 502, headers })
    const { iceServers } = await result.json()
    return Response.json({ iceServers }, { headers })
  },
}
