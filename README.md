# SKYSTRIKE · Step 3.3

Run `npm ci` and `npm run dev` with Node.js 22.12+ and use the printed URL in a WebGL 2 browser with DecompressionStream. Run `node --test` to exercise the flight model, chase framing, terrain clearance and instruments.

- W pitches down and S pitches up. A yaws left and D yaws right. Combine them to steer around local axes. Releasing brakes rotation, then holds the resulting attitude, including inverted flight.
- Either Shift key activates afterburner. A full charge lasts 8 seconds and recharges in 16 seconds. Release Shift after depletion before reactivating. Hidden tabs pause the simulation.
- The radar is north-up. The compass measures the projected nose direction from north and holds the previous reading at vertical. Airspeed is in knots and altitude in feet above the river datum. Health, missiles and ammunition are static indicators. The reticle is visual only.

## Tuning

Edit `flightSettings` in `src/flight.js`. The maximum pitch and yaw rates are 55 and 42 degrees/s. Pitch acceleration and braking are 185 and 235 degrees/s². Yaw acceleration and braking are 145 and 195 degrees/s². Cruise and boost speeds are 235 and 425 m/s. Acceleration and deceleration are 65 and 40 m/s². Capacity is 8 boost seconds and recharge is 0.5 boost seconds per second.

GitHub Actions runs `npm ci` and `npm run build` on each push to `main`, then publishes `dist` to GitHub Pages. Set the Pages source to GitHub Actions. The workflow matches the case of the GitHub repository name. Local production builds default to `/skystrike/`. To test a different capitalization, use the same `--base` option for build and preview.

- Default uses antialiasing, aircraft self-shadowing and up to 3 million pixels.
- Add `?quality=low` to reduce draw resolution to at most 950,000 pixels, halve texture dimensions, reduce tree density and use coarser terrain.
- Add `?benchmark` or `?quality=low&benchmark` to log 90 requestAnimationFrame intervals after 10 warmup frames in the developer console. This measures the moving preview after startup.

## Camera and maps

Edit `chaseSettings` in `src/chase-camera.js`. Local height, distance, focus offset, horizontal FOV and screenY control resting composition. The lag time constant is 0.09 s. The camera follows position immediately and smooths orientation along the shortest quaternion arc. The jet starts in a 12.4° climb.

One world unit is one metre. The alpine map uses the full 24.576 by 32.768 km elevation atlas including the terminal mountains. Beyond the edges, both axes mirror continuously. The 2,048 m tiles adapt mesh spacing to distance, stitch edges and batch tree instances. Surface detail uses two scales of a mipmapped noise texture. Terrain shading and clouds remain baked. The terrain safety floor bounds nearby elevation samples in both axes, keeping the jet and chase camera clear without leveling the aircraft.

## Optional map generation

All browser assets are included. To regenerate the map on a little-endian machine, compile tools/bake.cpp using C++17 and install NumPy and Pillow with WebP support in a Python environment. Run from a scratch directory, replacing ROOT with the project path.

```sh
c++ -O3 -ffast-math -std=c++17 "$ROOT/tools/bake.cpp" -o bake
./bake land
./bake sky
python3 "$ROOT/tools/pack.py" land grid sky
```
