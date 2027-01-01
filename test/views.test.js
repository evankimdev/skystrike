import { Look } from '../src/look.js'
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
    look: new Look(),
    interior: {
      anchor: { position: new Vector3(0, 0.92, -3.98) },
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
        if (cockpit) rig.look.turn(back)
        rig.update(jet, 0.24)
        assert.equal(
          rig.camera,
          cockpit ? rig.pilot : back ? rig.rear : rig.chase.camera,
        )
        if (!cockpit) continue
        const local = jet.worldToLocal(rig.camera.position.clone())
        assert.ok(local.distanceTo(new Vector3(0, 0.92, -3.98)) < 1e-8)
        const direction = rig.camera
          .getWorldDirection(new Vector3())
          .applyQuaternion(jet.quaternion.clone().invert())
        assert.ok(back ? direction.z > 0.74 : direction.z < -0.9)
      }
    }
  }
})

test('free look clamps only cockpit yaw, alternates shoulders and retraces each turn', () => {
  const head = new Look()
  head.held = true
  head.move(1000, 0, false)
  assert.equal(head.yaw, -3)
  head.move(1000, 0, true)
  const limit = (140 * Math.PI) / 180
  assert.ok(Math.abs(head.yaw + limit) < 1e-10)
  head.reset()
  for (const sign of [1, -1, 1]) {
    head.turn(true)
    head.update(0.12)
    const half = head.yaw
    head.update(0.12)
    assert.ok(Math.abs(head.yaw - sign * limit) < 1e-10)
    head.turn(false)
    head.update(0.12)
    assert.ok(Math.abs(head.yaw - half) < 1e-10)
    head.update(0.12)
    assert.equal(head.yaw, 0)
    assert.equal(head.pitch, 0)
  }
})
