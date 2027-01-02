# SKYSTRIKE · Free-for-all

The runtime loads `F16C_Block50_Interior.glb`. The original `F16C_Block50.glb` is retained as a backup outside the production bundle. Cockpit rendering shares the upgraded geometry with the exterior and uses the Pilot_Eye anchor. The two MFDs, combiner and attitude card use live textures. The needles, heading card, throttle and stick rotate about their supplied pivots. Gauge scales are approximate.

Run `npm ci` and `npm run dev` with Node.js 22.12+ and use the printed URL in a WebGL 2 browser with DecompressionStream. Run `node --test` to exercise the flight model, chase framing, terrain clearance and instruments.

- W pitches down and S pitches up. A yaws left and D yaws right. Q rolls left and E rolls right. Combine them to steer around local axes. Releasing brakes manual rotation. A bank redirects lift and turns the aircraft. Inverted flight needs compensation.
- Click to capture the pointer and press Escape to release. Move the mouse to orbit or turn your head, including while holding B. After one idle second the camera eases back over 0.48 seconds. B and C reset mouse offsets.
- Press C to toggle cockpit view. Hold B in either mode to look back and release to return. B selects an external nose view in chase mode and an over-the-shoulder view in cockpit mode. The cockpit renders in aircraft-local coordinates with a separate depth pass. B alternates shoulders. The glass carries heading, speed and altitude. The panel shows attitude, north-up radar, vertical speed in feet per minute, boost, health and remaining stores.
- Either Shift key activates afterburner. A full charge lasts 8 seconds and recharges in 16 seconds. Release Shift after depletion before reactivating. Keep the host tab visible to minimize timer throttling.
- The radar is north-up. The compass measures the projected nose direction from north and holds the previous reading at vertical. Airspeed is in knots and altitude in feet above the river datum. Both north-up radars cover an 8 km radius. Off-screen arrows have no distance cutoff. Edge arrows indicate off-screen aircraft. The chase reticle projects the barrel axis through the active camera, including lag and orbit. It uses the forward depth of an aligned aircraft or 800 m without one. It hides when outside the view and does not predict target motion.
- Hold Space for guns. Shots alternate between the left and right barrels at the same total firing rate. The sight projects the next round. Press M when LOCK appears. Press F for one flare burst. Both views show remaining charges. N is reserved. Click or use the keyboard to enable synthesized audio.
- The timer above the compass counts down from 05:00. K/D and the five-second kill feed appear on the left. The external radar sits on the right. Pilot labels use assigned callsigns. Hold Tab for scores and press L to leave. Five-minute matches have unlimited lives and five-second respawns with 100 HP, 480 rounds and four missiles. Equal top scores tie. The host starts rematches.
- Choose offline practice for five bots. Use `?bots=0` for solo flight or set 1–6 opponents. Terrain and midair impacts are lethal.

## Private rooms

Choose Create private room and share the eight-character code or click it to copy the invitation. Open the link and choose Join or enter the code manually. Rooms are for 2–4 players. Anyone with the code can enter before the match. No account is required. The host must remain connected. Leave and create a new room if the host exits.

GitHub Pages serves static files. PeerJS Cloud provides signaling. Google and Cloudflare STUN support direct WebRTC connections. Networks that block direct connectivity require a separately configured TURN service. See [relay setup, diagnostics and two-device tests](relay/README.md). Use trusted participants because direct peers can learn one another’s network addresses. A disconnected pilot has a 20-second slot reservation for automatic reconnection in the same tab.

Guests send control inputs over ordered WebRTC data channels. The host runs flight and combat and distributes snapshots and effects up to 30 times per second. Clients smooth corrections and extrapolate for up to 100 ms. High latency affects control response. No host migration or mid-match joining. Scores are per match.

## Spawn placement

Practice and private matches use the same spawn planner. The host shares a fresh starting angle each round. Aircraft reserve positions in slot order, usually 1.65–3.1 km from the busiest group. Each requires 1,100 m horizontal and 150 m vertical separation, a projected horizontal miss distance of 450 m over six seconds, and 300 m clearance over land or water sampled for 1,792 m ahead. Bots initially follow their assigned headings. The planner rejects head-on approaches, penalizes firing lanes and projectiles, and retries after 250 ms if no safe position exists. Each pilot avoids the last ten spawn sites by at least 900 m horizontally and changes heading by at least 25° and altitude by at least 80 m from the previous spawn. There is no temporary immunity.

## Combat tuning

Edit `src/combat/rules.js`. Guns fire 20 rounds/s at 1150 m/s for 12 damage per hit. Missiles use an 18° half-angle, 2.8 km range, 0.65 s acquisition, 0.85 s launch cooldown, 426 m/s top speed and 110 peak damage tapering to zero at 24 m. The seeker turns at up to 0.72 rad/s and breaks lock beyond 38°. Each flare deployment has a 68% chance per incoming missile within 900 m to divert it. Pilots and bots have six deployments per life, restored on respawn. Each bot responds once per incoming missile, even if diversion fails. The supplied Missile_AAM_01.glb is shared across rails and launches. Bot speed is 198 m/s with faster breakaways and up to 296 m/s in pursuit. Bots prefer 300, 750, 1,500, 480 and 1,050 m above local terrain (1,250 m for the optional sixth). They change altitude in pursuit and check the next 1,120 m for rising ground. Bots use simplified steering and share the player's weapon and damage rules. The simulation ticks at 120 Hz independently of rendering.

## Tuning

Edit `flightSettings` in `src/flight.js`. Each axis has its own rate limit and smooth acceleration and braking ramps. Reversals brake through zero.

| Axis | Limit (°/s) | Peak acceleration (°/s²) | Peak braking (°/s²) |
| --- | --- | --- | --- |
| Pitch | 35.75 | 100.75 | 126.75 |
| Yaw | 25.2 | 72 | 90 |
| Roll | 88 | 248 | 312 |

World velocity is integrated at 240 Hz. Gravity acts downward at 9.81 m/s². At 235 m/s the trimmed wing supports level flight. Lift slope is up to 820 m/s² per radian at cruise with a 245 m/s² limit. Drag includes a quadratic term (0.00012 per metre), extra drag above cruise, maneuver drag and separated-flow drag. There is no minimum airspeed. The safety cap is 410 m/s. Six contact points sample the 16 m height grid and river datum.

Afterburner adds up to 65 m/s² of thrust and targets 352.5 m/s in level flight. Capacity is 8 seconds and recharge is 0.5 seconds per second.

STALL appears at 24° absolute angle of attack and clears below 17°. Deep separation leaves 68% control authority. Reduce the angle between the nose and the flight path, then regain airspeed before pulling up. For a nose-high stall use W to lower the nose. The simulation never forces a recovery attitude.

GitHub Actions runs `npm ci` and `npm run build` on each push to `main`, then publishes `dist` to GitHub Pages. Set the Pages source to GitHub Actions. The workflow matches the case of the GitHub repository name. Local production builds default to `/skystrike/`. To test a different capitalization, use the same `--base` option for build and preview.

- Default uses antialiasing, aircraft self-shadowing and up to 3 million pixels.
- Add `?quality=low` to reduce draw resolution to at most 950,000 pixels, halve texture dimensions, reduce tree density and use coarser terrain.
- Add `?benchmark` or `?quality=low&benchmark` to log 90 requestAnimationFrame intervals after 10 warmup frames in the developer console. This measures the moving preview after startup.

## Camera and maps

Edit `chaseSettings` in `src/chase-camera.js`. Local height, distance, focus offset, horizontal FOV, imageScale (0.85) and screenY control resting composition. Quaternion tracking uses lagSeconds (0.22 s) for rotation and boomSeconds (0.075 s) for additional position lag. Response (9 per second) controls how quickly framing opens in hard turns and settles afterward. The jet starts in a 12.4° climb.

The analytic sky uses altitude-dependent scattering and a shared horizon function for the mountains, river and canopy. The old sky images remain as source assets outside the build. The water keeps its animated wave normals and reflects sky colour and sunlight. It does not render a second pass of the cloud volumes.

Cloud banks are seeded independently per 5.8 km cell. They drift east at 6 m/s and north at 2.3 m/s based on the match clock. Formation centers range from 1,850–3,250 m and 4,400–6,700 m. The renderer marches instanced volumes into a reduced-resolution colour and depth target, then depth-tests them against the world. Distance and frustum culling bound rendering work. Standard quality uses a 26 km radius and up to 490,000 cloud pixels. Low uses 20 km, up to 135,000 pixels and fewer samples. Cloud depth is approximate at intersections. Clouds affect visibility and lighting, while radar, targeting and combat rules remain unchanged.

The altitude warning and soft ceiling begin at 25,000 ft above the river datum. Vertical acceleration is progressively reduced up to 30,000 ft. Momentum can carry an aircraft higher before it descends. The limit acts on velocity, leaving the pilot in control of attitude. See `src/airspace.js`.

One world unit is one metre. The alpine map uses the full 24.576 by 32.768 km elevation atlas including the terminal mountains. Beyond the edges, both axes mirror continuously. The original compressed height grid and terrain color atlas remain resident. Chunk streaming manages world coverage, mesh instances and trees locally without requests during flight. Five shared grids use 8, 16, 32, 64 and 128 m spacing. The 8 m grid interpolates the original 16 m samples with small surface relief. A shared vertex shader collapses edges to the next lattice before switching grids. The existing CPU clearance sampler still uses the original heights.

### Terrain tuning

Edit `graphics` and its low preset in `src/maps/alpine/streaming.js`. Reload after changing settings.

| Setting | Default | Low |
| --- | --- | --- |
| chunkSize in m (multiples of 128, minimum 512) | 1024 | 1024 |
| renderDistance in m | 30000 | 30000 |
| lodEnds in m, ascending | 1200 / 4300 / 10000 / 20500 | 0 / 2200 / 6500 / 15000 |
| textureSize in texels, power of two | 512 | 256 |
| anisotropy | 4 | 2 |
| vegetationDensity multiplier | 1 | 0.42 |
| forestRange in m | 6600 | 4300 |
| lookAheadSeconds | 4 | 4 |
| uploadsPerFrame for new tree chunks | 2 | 1 |

Keep the horizon beyond the existing 28.5 km haze cutoff. Altitude above 2600 m increases the distance used for detail selection. The four-second prediction covers 940 m at cruise and 1410 m at level boost speed. Terrain geometry is always available in all directions. Forest generation uses a distance and visibility queue, with a 1.5 ms soft budget checked between chunks. Forest instances fade with distance. The material uses the baked atlas for global color and locally generated tiled height and normal variation for near detail.

## Optional map generation

All browser assets are included. To regenerate the map on a little-endian machine, compile tools/bake.cpp using C++17 and install NumPy and Pillow with WebP support in a Python environment. Run from a scratch directory, replacing ROOT with the project path.

```sh
c++ -O3 -ffast-math -std=c++17 "$ROOT/tools/bake.cpp" -o bake
./bake land
./bake sky
./bake zenith
python3 "$ROOT/tools/pack.py" land grid sky zenith
```
