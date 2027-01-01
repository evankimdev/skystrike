# SKYSTRIKE · Step 3.2

Run `npm ci` and `npm run dev` with Node.js 22.12+ and use the printed URL in a current WebGL 2 browser with DecompressionStream. Flight starts automatically at 235 m/s along the aircraft nose. Hold W to pitch down or S to pitch up. Release to hold the current attitude, including inverted flight. At the default 60 degrees per second a complete loop takes six seconds. The starting 12.4° attitude produces a gentle climb. At the terrain clearance limit the jet follows the valley floor without changing its pitch. Pull away from the ground to climb.

Hold either Shift key for afterburner and release to coast back to cruise. A full tank supplies 8 seconds and takes 16 seconds to recharge. After depletion release Shift before activating again. Fuel is internal with no HUD. Hidden tabs pause simulation.

Tune pitchRate (degrees per second) and the speed and boost values in `src/flight.js`. Speeds are in m/s and acceleration and deceleration in m/s². Boost capacity is measured in seconds and recharge rate in boost seconds per second. Run `node --test` to check timing, depletion, camera tracking and valley repetition.

GitHub Actions runs `npm ci` and `npm run build` on each push to `main`, then publishes `dist` to GitHub Pages. Set the Pages source to GitHub Actions. The workflow matches the case of the GitHub repository name. Local production builds default to `/skystrike/`. To test a different capitalization, use the same `--base` option for build and preview.

- Default uses antialiasing, aircraft self-shadowing and up to 3 million pixels.
- Add `?quality=low` to reduce draw resolution to at most 950,000 pixels, halve texture dimensions, reduce tree density and use coarser terrain.
- Add `?benchmark` or `?quality=low&benchmark` to log 90 requestAnimationFrame intervals after 10 warmup frames in the developer console. This measures the moving preview after startup.

## Camera and maps

Edit chaseSettings in src/chase-camera.js. Height, distance and targetOffset are aircraft-local. FOV is horizontal in degrees. screenY shifts the optical center. The map supplies an initial 12.4 degree nose-up pose so the camera sees the valley horizon while retaining the higher aircraft-relative view. The GLB remains unchanged.

The alpine module returns spawn, pitch and update(camera). The aircraft rotates around local X and travels along local negative Z with a constant chase offset. The original 24.576 by 32.768 km map has a closed valley. For continuous straight flight, the open valley repeats in mirrored sections every 22.528 km with the terminal mountains rendered as a distant backdrop. The 2,048 m tiles adapt mesh spacing to distance, stitch edges and batch tree instances. Clouds, terrain shading and time of day are baked. Water is a shaded plane clipped by the channel.

## Optional map generation

All browser assets are included. To regenerate the map on a little-endian machine, compile tools/bake.cpp using C++17 and install NumPy and Pillow with WebP support in a Python environment. Run from a scratch directory, replacing ROOT with the project path.

```sh
c++ -O3 -ffast-math -std=c++17 "$ROOT/tools/bake.cpp" -o bake
./bake land
./bake sky
python3 "$ROOT/tools/pack.py" land grid sky
```
