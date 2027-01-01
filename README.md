# SKYSTRIKE · Step 2

Run `npm ci` and `npm run dev` with Node.js 22.12+ and use the printed URL in a current WebGL 2 browser with DecompressionStream. The preview is stationary and draws on demand. No controls or HUD are included.

For GitHub Pages, build with `npm run build` and use the contents of dist as the static site. Relative asset links work at the repository subpath. Use `npm run preview` for local production testing.

- Default uses antialiasing, aircraft self-shadowing and up to 3 million pixels.
- Add `?quality=low` to reduce draw resolution to at most 950,000 pixels, halve texture dimensions, reduce tree density and use coarser terrain.
- Add `?benchmark` or `?quality=low&benchmark` to log 90 requestAnimationFrame intervals after 10 warmup frames in the developer console. This measures continuous rendering of the stationary view, excluding startup, streaming and movement.

## Camera and maps

Edit chaseSettings in src/chase-camera.js. Height, distance and targetOffset are aircraft-local. FOV is horizontal in degrees. screenY shifts the optical center. The map supplies a stationary 12.4 degree nose-up pose so the camera sees the valley horizon while retaining the higher aircraft-relative view. The GLB remains unchanged.

The alpine module returns spawn, pitch and update(camera). The map is finite, 24.576 by 32.768 km. The 2,048 m tiles adapt mesh spacing to distance, stitch edges and batch tree instances. Clouds, terrain shading and time of day are baked. Water is a shaded plane clipped by the channel. For future moving views call update after the camera transforms change, track the aircraft with the shadow camera and refresh the shadow map. Tile creation is synchronous and has not been profiled in flight.

## Optional map generation

All browser assets are included. To regenerate the map on a little-endian machine, compile tools/bake.cpp using C++17 and install NumPy and Pillow with WebP support in a Python environment. Run from a scratch directory, replacing ROOT with the project path.

```sh
c++ -O3 -ffast-math -std=c++17 "$ROOT/tools/bake.cpp" -o bake
./bake land
./bake sky
python3 "$ROOT/tools/pack.py" land grid sky
```
