# SKYSTRIKE 1.0

Run `npm ci` followed by `npm run dev` using Node.js 22.12+ and open the local URL printed by Vite. Use a WebGL 2 browser.

Run `npm run build` and `npm run preview` to serve the production build.

The scene uses the supplied F16C_Block50.glb in its original coordinate system. The camera offset and focus in src/chase-camera.js are local to the aircraft. Call update(aircraft) after future pose changes and before rendering. The static preview only redraws on initial layout, resize and WebGL context restoration.

## Chase camera

Edit `chaseSettings` in `src/chase-camera.js`. Height and distance set the local Y and Z position. The target offset is a local XYZ point relative to the aircraft origin. Horizontal FOV is in degrees. The screenY fraction moves the aiming point down the viewport independently of pitch. After runtime changes, call resize(aspect) for projection settings and update(aircraft) for pose settings before drawing.
