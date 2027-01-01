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
  near(flight.pitchVelocity, -18.5)
  near(flight.yawVelocity, 14.5)
  fly(plane, flight, 1, { pitch: -1, yaw: 1 }, sky)
  near(flight.pitchVelocity, -55)
  near(flight.yawVelocity, 42)
  fly(plane, flight, 0.1, {}, sky)
  near(flight.pitchVelocity, -31.5)
  near(flight.yawVelocity, 22.5)
  fly(plane, flight, 0.25, {}, sky)
  const held = plane.quaternion.clone()
  fly(plane, flight, 3, {}, sky)
  assert.ok(held.equals(plane.quaternion))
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
      (sign > 0 ? 0 : 180) + sign * 42 * (1 - 21 / 145),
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
      { pitch: 1, yaw: 1, boost: true },
      { pitch: -1, yaw: -1 },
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
      4.95,
      0.001,
    )
    for (let i = 0; i < 2 * fps; i++) chase.update(jet, 1 / fps)
    near(
      jet
        .worldToLocal(chase.camera.position.clone())
        .distanceTo(new Vector3(0, 10.1, 36.2)),
      0,
      0.0001,
    )
  }
})
