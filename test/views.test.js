import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3, Quaternion, PerspectiveCamera } from 'three'
import { ChaseCamera } from '../src/chase-camera.js'
import { Views } from '../src/views.js'

// Exercise real camera updates without constructing WebGL resources.
test('B and C select the correct eye on the first frame through a full roll', () => {
  const rig = Object.create(Views.prototype)
  const jet = new Object3D()
  jet.position.set(400, 2000, -30000)
  Object.assign(rig, {
    chase: new ChaseCamera(),
    rear: new PerspectiveCamera(),
    eye: new PerspectiveCamera(),
    pilot: new PerspectiveCamera(),
    look: new Quaternion(),
    interior: {
      sun: { position: new Vector3(), target: new Object3D() },
      lightDirection: new Vector3(1, 2, 3),
      inverse: new Quaternion(),
    },
  })
  rig.resize(16 / 9)
  for (let i = 0; i <= 120; i++) {
    jet.rotation.z = (i * Math.PI) / 60
    for (const cockpit of [true, false]) {
      rig.cockpit = cockpit
      for (const back of [false, true, false]) {
        rig.back = back
        rig.update(jet, 1 / 60)
        assert.equal(
          rig.camera,
          cockpit ? rig.pilot : back ? rig.rear : rig.chase.camera,
        )
        if (!cockpit) continue
        const local = jet.worldToLocal(rig.camera.position.clone())
        assert.ok(local.distanceTo(rig.eye.position) < 1e-8)
        const direction = rig.camera
          .getWorldDirection(new Vector3())
          .applyQuaternion(jet.quaternion.clone().invert())
        assert.ok(back ? direction.z > 0.9 : direction.z < -0.9)
      }
    }
  }
})
