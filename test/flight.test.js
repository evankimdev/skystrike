import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3, MathUtils } from 'three'
import { Flight, flightSettings } from '../src/flight.js'
import { ChaseCamera } from '../src/chase-camera.js'
import { valleyDepth, valleyEast } from '../src/maps/alpine/route.js'

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, String(actual))

test('frame rate does not affect speed, distance or fuel, even when crossing limits', () => {
  function fly(fps) {
    const f = new Flight()
    for (const [seconds, held] of [
      [2, false],
      [10, true],
      [4, false],
      [2, true],
      [1, false],
    ]) {
      for (let i = 0; i < seconds * fps; i++) f.update(1 / fps, held)
    }
    return f
  }
  const reference = fly(1)
  for (const fps of [24, 30, 60, 144]) {
    const f = fly(fps)
    // Midpoint integration at fractional tick lengths agrees within 0.1 mm.
    assert.ok(Math.abs(f.distance - reference.distance) < 0.0001)
    close(f.speed, reference.speed)
    close(f.fuel, reference.fuel)
  }
})

test('boost ramps, locks out when empty and recharges before reuse', () => {
  const f = new Flight()
  f.update(2, false)
  close(f.distance, 470)
  f.update(1, true)
  assert.ok(f.speed > 235 && f.speed < 300)
  assert.ok(f.distance > 705 && f.distance < 737.5)
  f.update(3, true)
  assert.ok(f.speed > 345 && f.speed < 352.5)
  f.update(4, true)
  assert.equal(f.boosting, false)
  close(f.fuel, 0)
  f.update(1, true)
  assert.equal(f.boosting, false)
  assert.ok(f.speed < 345 && f.speed > 235)
  f.update(15, false)
  assert.ok(Math.abs(f.speed - 235) < 1)
  close(f.fuel, 8)
  f.update(1, true)
  assert.ok(f.boosting)
  f.update(1, false)
  assert.ok(f.speed > 235 && f.speed < 300)
  close(f.fuel, 7.5)
})

test('partial-frame depletion splits powered and unpowered travel', () => {
  const f = new Flight({
    ...flightSettings,
    boostCapacity: 0.5,
    acceleration: 20,
    deceleration: 10,
    rechargeRate: 0.2,
  })
  f.update(1, true)
  const split = new Flight(f.settings)
  split.update(0.5, true)
  split.update(0.5, false)
  close(f.distance, split.distance)
  close(f.speed, split.speed)
  close(f.fuel, 0.1)
})

test('camera retains local position and aim over distance and viewport changes', () => {
  const aircraft = new Object3D()
  aircraft.rotation.x = MathUtils.degToRad(12.4)
  const chase = new ChaseCamera()
  for (const d of [0, 3500, 18432, 45056, 100000]) {
    aircraft.position.set(510, 745, -d)
    chase.resize(d === 0 ? 16 / 9 : 4 / 3)
    chase.update(aircraft)
    const local = aircraft.worldToLocal(chase.camera.position.clone())
    close(local.distanceTo(new Vector3(0, 10.1, 36.2)), 0)
    const aim = aircraft.position.clone().sub(chase.camera.position).normalize()
    close(aim.dot(chase.camera.getWorldDirection(new Vector3())), 1)
    close(aircraft.rotation.x, MathUtils.degToRad(12.4))
  }
})

test('valley sampling stays continuous across each turnaround', () => {
  for (let i = -4096; i <= 100000; i++) {
    assert.ok(valleyDepth(i) >= -4096 && valleyDepth(i) <= 28672)
    assert.ok(valleyEast(i) >= -12288 && valleyEast(i) <= 12288)
    close(Math.abs(valleyEast(i + 1) - valleyEast(i)), 1)
    close(Math.abs(valleyDepth(i + 1) - valleyDepth(i)), 1)
  }
})
