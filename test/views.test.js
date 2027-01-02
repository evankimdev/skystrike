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
        assert.ok(back ? direction.z > 0.74 : direction.z < -0.45)
      }
    }
  }
})

test('free look clamps only cockpit yaw, alternates shoulders and retraces each turn', () => {
  const head = new Look()
  head.move(1000, 0, false)
  assert.equal(head.yaw, -1.5)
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

test('mouse motion is immediate, inactivity returns to current view after one second', () => {
  for (const back of [false, true]) {
    const look = new Look()
    look.turn(back)
    look.update(0.24)
    const start = look.yaw
    look.move(300, 240, true)
    look.update(0.99)
    assert.ok(Math.abs(look.yaw - start + 0.45) < 1e-9)
    assert.ok(look.pitch < 0)
    look.update(0.25)
    assert.ok(look.yaw > start - 0.45 && look.yaw < start)
    look.update(0.25)
    assert.equal(look.yaw, start)
    look.reset()
    assert.equal(look.yaw, 0)
    assert.equal(look.pitch, 0)
  }
})

test('orbit in either external view keeps radius and projected centre without steering', () => {
  const jet = new Object3D()
  jet.rotation.set(0.3, -0.6, 1.2)
  jet.position.set(124, 380, -2341)
  const before = jet.quaternion.clone()
  const rig = Object.assign(Object.create(Views.prototype), {
    chase: new ChaseCamera(),
    rear: new PerspectiveCamera(),
    look: new Look(),
    orbit: new Quaternion(),
    tilt: new Quaternion(),
    right: new Vector3(),
    orbitDirection: new Vector3(),
  })
  for (const back of [false, true]) {
    rig.back = back
    rig.look.reset()
    rig.update(jet, 0)
    const radius = rig.camera.position.distanceTo(jet.position)
    rig.camera.updateMatrixWorld()
    const center = jet.position.clone().project(rig.camera)
    const start = rig.camera.position.clone()
    rig.look.move(1000, 310, false)
    rig.update(jet, 0.1)
    rig.camera.updateMatrixWorld()
    assert.ok(rig.camera.position.distanceTo(start) > 25)
    assert.ok(
      Math.abs(rig.camera.position.distanceTo(jet.position) - radius) < 1e-7,
    )
    assert.ok(
      jet.position.clone().project(rig.camera).distanceTo(center) < 1e-7,
    )
    assert.ok(jet.quaternion.equals(before))
  }
})

test('rear boom inherits the chase lag through a rolling turn', () => {
  const rig = Object.assign(Object.create(Views.prototype), {
    chase: new ChaseCamera(),
    rear: new PerspectiveCamera(),
    look: new Look(),
    back: true,
  })
  const jet = new Object3D()
  rig.update(jet, 0)
  jet.rotation.set(0.1, 0.3, 0.25)
  rig.update(jet, 1 / 60)
  assert.ok(
    rig.rear.up.distanceTo(jet.up.clone().applyQuaternion(jet.quaternion)) >
      0.1,
  )
  assert.ok(rig.rear.up.distanceTo(rig.chase.camera.up) < 1e-6)
  for (let i = 0; i < 240; i++) rig.update(jet, 1 / 60)
  assert.ok(
    jet
      .worldToLocal(rig.rear.position.clone())
      .distanceTo(new Vector3(0, 6, -34)) < 0.001,
  )
})
