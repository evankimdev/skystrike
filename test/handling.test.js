import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3, MathUtils } from 'three'
import { Flight, flightSettings, fly } from '../src/flight.js'
import { ChaseCamera } from '../src/chase-camera.js'
import { feet, knots, heading } from '../src/instruments.js'

const sky = () => -Infinity
const near = (a, b, tolerance = 1e-6) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`)

test('heading uses the projected nose and retains bearing when vertical', () => {
  const plane = new Object3D()
  for (let i = 0; i < 8; i++) {
    plane.rotation.y = (-Math.PI * i) / 4
    near(heading(plane.quaternion), 45 * i)
  }
  plane.rotation.set(Math.PI / 2, 0, 0)
  near(heading(plane.quaternion, 33), 33)
  assert.equal(knots(235), 457)
  assert.equal(knots(425), 826)
  assert.equal(feet(745), 2444)
})

test('input ramps to individual limits and brakes without leveling', () => {
  const plane = new Object3D()
  const flight = new Flight()
  fly(plane, flight, 0.1, { pitch: -1, yaw: 1 }, sky)
  assert.ok(flight.pitchVelocity < 0 && flight.pitchVelocity > -10)
  assert.ok(flight.yawVelocity > 0 && flight.yawVelocity < 10)
  fly(plane, flight, 1, { pitch: -1, yaw: 1 }, sky)
  near(flight.pitchVelocity, -35.75)
  near(flight.yawVelocity, 25.2)
  fly(plane, flight, 0.1, {}, sky)
  assert.ok(flight.pitchVelocity > -35.75 && flight.pitchVelocity < -30)
  assert.ok(flight.yawVelocity < 25.2 && flight.yawVelocity > 20)
  fly(plane, flight, 0.4, {}, sky)
  const held = plane.up.clone().applyQuaternion(plane.quaternion).y
  fly(plane, flight, 3, {}, sky)
  near(plane.up.clone().applyQuaternion(plane.quaternion).y, held)
})

test('pure yaw uses local up and reverses its world direction inverted', () => {
  for (const sign of [-1, 1]) {
    const jet = new Object3D()
    if (sign < 0) jet.rotateX(Math.PI)
    const up = jet.up.clone().applyQuaternion(jet.quaternion)
    fly(jet, new Flight(), 1, { yaw: -1 }, sky)
    near(up.distanceTo(jet.up.clone().applyQuaternion(jet.quaternion)), 0)
    assert.ok(jet.position.x > 0)
    near(
      heading(jet.quaternion),
      (sign > 0 ? 0 : 180) + sign * 25.2 * (1 - 31.5 / 120),
      0.001,
    )
  }
})

test('mixed input, reversal, boost and damping agree across frame rates', () => {
  function run(fps) {
    const jet = new Object3D(),
      flight = new Flight(),
      chase = new ChaseCamera()
    chase.update(jet, 0)
    for (const controls of [
      { pitch: 1, yaw: 1, roll: 1, boost: true },
      { pitch: -1, yaw: -1, roll: -1 },
      { pitch: -1 },
      {},
    ]) {
      for (let i = 0; i < fps; i++) {
        fly(jet, flight, 1 / fps, controls, sky)
        chase.update(jet, 1 / fps)
      }
    }
    return { jet, chase }
  }
  const ref = run(60)
  for (const fps of [24, 30, 90, 144]) {
    const { jet, chase } = run(fps)
    near(jet.quaternion.angleTo(ref.jet.quaternion), 0, 0.00002)
    near(jet.position.distanceTo(ref.jet.position), 0, 0.02)
    near(chase.camera.position.distanceTo(ref.chase.camera.position), 0, 0.025)
  }
})

test('camera trails turns, follows loops continuously and returns to the approved offset', () => {
  for (const fps of [24, 60, 144]) {
    const jet = new Object3D(),
      chase = new ChaseCamera()
    chase.update(jet, 0)
    const last = chase.camera.quaternion.clone()
    for (let i = 0; i < 8 * fps; i++) {
      jet.rotateX(MathUtils.degToRad(flightSettings.pitchRate / fps))
      chase.update(jet, 1 / fps)
      assert.ok(
        MathUtils.radToDeg(last.angleTo(chase.camera.quaternion)) <=
          flightSettings.pitchRate / fps + 0.001,
      )
      last.copy(chase.camera.quaternion)
    }
    near(
      MathUtils.radToDeg(chase.orientation.angleTo(jet.quaternion)),
      7.865,
      0.001,
    )
    for (let i = 0; i < 4 * fps; i++) chase.update(jet, 1 / fps)
    near(
      jet
        .worldToLocal(chase.camera.position.clone())
        .distanceTo(new Vector3(0, 10.1, 36.2)),
      0,
      0.0001,
    )
  }
})

test('roll in either direction stays on the longitudinal axis through inversion and full rotations', () => {
  for (const sign of [-1, 1]) {
    const jet = new Object3D(),
      f = new Flight()
    // Isolate local roll from the gravity-driven coordinated turn.
    f.settings = { ...flightSettings, gravity: 0 }
    jet.rotateY(0.7).rotateX(0.8)
    const start = jet.quaternion.clone()
    const nose = new Vector3(0, 0, -1).applyQuaternion(start)
    for (let i = 0; i < 240 * 5; i++) {
      fly(jet, f, 1 / 240, { roll: sign }, sky)
      near(
        new Vector3(0, 0, -1).applyQuaternion(jet.quaternion).distanceTo(nose),
        0,
      )
      const angle = 88 * ((i + 1) / 240 - (0.75 * 88) / 248)
      if (i > 240)
        near(
          jet.quaternion.angleTo(start),
          Math.acos(Math.cos(MathUtils.degToRad(angle))),
        )
    }
    fly(jet, f, 1, {}, sky)
    const held = jet.quaternion.clone()
    fly(jet, f, 2, {}, sky)
    assert.ok(held.equals(jet.quaternion))
  }
})

test('climbs lose energy, dives gain it and boost retains angle dependence', () => {
  for (const boost of [false, true]) {
    const speeds = [-1, -0.5, 0, 0.5, 1].map((slope) => {
      const jet = new Object3D(),
        f = new Flight()
      jet.rotateX(Math.asin(slope))
      fly(jet, f, 7, { boost }, sky)
      near(f.speed, f.velocity.length())
      return f.speed
    })
    assert.ok(speeds.every((v, i) => !i || v < speeds[i - 1]))
    near(speeds[2], 235 * (boost ? 1.5 : 1), 0.4)
  }
  const f = new Flight(),
    jet = new Object3D()
  jet.rotateX(-Math.PI / 2)
  fly(jet, f, 90, {}, sky)
  assert.ok(f.speed < flightSettings.maxSpeed)
})

test('mixed rolls and loops keep projected wing tips and tail in frame', () => {
  const jet = new Object3D(),
    f = new Flight(),
    cam = new ChaseCamera()
  cam.resize(2.4)
  cam.update(jet, 0)
  const points = [
    [-5, 0, 2],
    [5, 0, 2],
    [0, 3, 5],
    [0, -1, 6],
    [0, 0, -8.5],
    [-3, -0.2, 6],
    [3, -0.2, 6],
  ].map((p) => new Vector3(...p))
  for (const input of [
    { pitch: -1 },
    { roll: 1 },
    { pitch: -1, roll: -1, yaw: 1 },
    { pitch: 1, yaw: -1, roll: 1 },
    { yaw: 1 },
    {},
  ]) {
    for (let i = 0; i < 300; i++) {
      fly(jet, f, 1 / 60, input, sky)
      cam.update(jet, 1 / 60)
      cam.camera.updateMatrixWorld()
      for (const point of points) {
        const p = jet.localToWorld(point.clone()).project(cam.camera)
        assert.ok(
          Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98,
          JSON.stringify([input, p]),
        )
      }
    }
  }
})

test('zoom scales projected wingspan once and keeps the pivot and angle fixed', () => {
  const jet = new Object3D()
  const chase = new ChaseCamera()
  const old = new ChaseCamera({ ...chase.settings, imageScale: 1 })
  for (const aspect of [0.6, 16 / 9, 2.4]) {
    const widths = [old, chase].map((rig) => {
      rig.resize(aspect)
      rig.update(jet)
      rig.camera.updateMatrixWorld()
      const center = new Vector3().project(rig.camera)
      near(center.x, 0)
      near((1 - center.y) / 2, 0.703)
      return new Vector3(5, 0, 2).project(rig.camera).x
    })
    near(widths[1] / widths[0], 0.85)
    near(old.camera.quaternion.angleTo(chase.camera.quaternion), 0)
  }
})
