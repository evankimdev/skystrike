# Multiplayer connectivity

GitHub Pages hosts the game. PeerJS Cloud registers the room and exchanges offers, answers and ICE candidates over secure WebSockets. Google and Cloudflare STUN help browsers discover direct paths. Without a TURN endpoint, networks that block those paths cannot connect. Changing the signaling host alone will not provide a relay. Optional repository variables `VITE_SIGNAL_HOST` and `VITE_SIGNAL_PORT` select a TLS PeerServer at its root path.

The host runs the simulation. The guest sends inputs and receives snapshots and events on an ordered WebRTC channel. The room is ready after signaling registration. The host reserves a slot after receiving a versioned hello, and the guest confirms the welcome and roster before treating the connection as established. Reconnection uses an in-memory token. Keep the same tab open. A refresh loses the token, and the host leaving ends the room.

## Enable a hosted TURN relay

This optional Cloudflare example requires your own account. Review [TURN pricing and supported transports](https://developers.cloudflare.com/realtime/turn/) before enabling it. Relay traffic can incur charges. No account, Worker or key is created by the Pages deployment.

1. Create a dedicated [Realtime TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/) and retain the key ID and key secret privately. The Worker requests temporary credentials valid for one hour. The game refreshes its configuration every ten minutes for new connections.
2. From a checkout of the repository, use a terminal in the relay folder. Confirm the Cloudflare account and review the Worker name and rate limit namespace in wrangler.toml. Use a unique namespace number if that one is already in use. Set the two secrets using the interactive prompts. The second prompt takes the TURN key secret, not a general account API token.

   ```sh
   cd relay
   npx wrangler login
   npx wrangler deploy
   # For private testing, run npx wrangler secret put ALLOWED_IPS here.
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```

   For a private test, set `npx wrangler secret put ALLOWED_IPS` **before setting the TURN keys** and supply the comma-separated public IP addresses of the test networks. Update this list if addresses change. The Worker checks the requesting origin and rate-limits issuance to 12 requests per minute per IP per Cloudflare location. Origin checks and rate limits are not authentication or a spending cap. Without an allowlist, anyone able to reproduce the request can obtain temporary credentials. For broader access, add user authentication and monitor usage.
3. In GitHub, open **Settings → Secrets and variables → Actions → Variables**. Create the repository variable `VITE_TURN_ENDPOINT` with just the HTTPS Worker URL ending in `/ice`, e.g. `https://skystrike-turn.YOUR-SUBDOMAIN.workers.dev/ice`. Never put a key, secret or token in the repository, a Vite variable or a URL.
4. Run **Actions → Deploy SKYSTRIKE to GitHub Pages → Run workflow** on main. Reload both computers. Test [relay only](https://evankimdev.github.io/skystrike/?relay=only) on both computers. Look for `relay-configured`, `route relay relay` and `handshake-complete` in the developer console. Return to the ordinary URL to prefer direct connections. For rollback, remove the variable, redeploy and revoke the TURN key.
5. Another issuer may be used instead. Serve a non-cached HTTPS GET response to the origin `https://evankimdev.github.io` with an `iceServers` object or array containing TURN URLs, username and temporary credential. Include UDP and TLS on port 443 where available. No cookies or URL parameters are sent. Use credentials valid longer than the refresh interval and expected session.

## Check two MacBooks

1. Open [SKYSTRIKE](https://evankimdev.github.io/skystrike/) on each Mac. Hard reload with Command–Shift–R. Use current Chrome for the first test. Grant local network access if prompted and permitted by the network owner.
2. Expand **Connection diagnostics** in the lobby on both devices. Use **Copy diagnostics** after a failed attempt. On Mac A create a room and keep it open. On Mac B enter the eight-character code or open the copied invitation and press Join. Both rosters should list both pilots.
3. Start the match. Compare clocks and hold Tab to compare standings. Turn and fire on one Mac, check contact movement and firing on the other. Fly into terrain, check the death and the five-second return with full health. Briefly disconnect the guest Wi-Fi and restore it promptly. Keep both tabs open. A short outage may leave the existing connection intact. If the channel fails, the host holds the slot for 20 seconds from detection. The aircraft remains in the simulation.
4. Leave the room, reverse host roles and repeat. Then move one Mac to a phone hotspot while the other stays on Wi-Fi and create a fresh room. If joining fails, save the diagnostics from both devices, browser versions and network type. Do not share private codes, credentials or raw WebRTC dumps.

## Reading the logs

- No `registered` means the signaling service has not acknowledged the registration. Check access to PeerJS Cloud or your configured signal server.
- `peer-unavailable` can indicate an expired signaling offer. It does not prove the code is invalid. Check the latest code, keep the host tab awake, and use **Refresh registration** on the host. Wait for `registration-restored` before retrying on the guest. Late expiry events can belong to a previous attempt.
- `remote-answer` followed by ICE failure means signaling worked but media transport could not connect. Check the candidate types and TURN configuration. A single candidate error is not fatal if another route connects.
- `relay-unconfigured` means direct connections only. `relay-credentials-unavailable` indicates a failed or invalid credential response. Check the URL, Worker secrets, access policy and quotas.
- `channel-open` without `handshake-complete` points to a failed application handshake. Reload both devices to use the same protocol.
- `first-snapshot` confirms the guest received match state after Start. After an interruption, look for `resuming slot` and another snapshot.
