import assert from 'node:assert/strict'
import test from 'node:test'
import { Object3D, PerspectiveCamera } from 'three'
import {
  taperStart,
  ceiling,
  verticalAcceleration,
  botClimb,
} from '../src/airspace.js'
import { Flight, fly } from '../src/flight.js'
import { formations, noiseVolume, wind } from '../src/maps/alpine/weather.js'

test('cloud cells and density repeat across clients regardless of traversal order', () => {
  const cells = [
    [-2, 7],
    [0, -2],
    [3, 1],
    [0, 0],
    [-97, -17],
  ]
  const sample = ([x, z]) =>
    formations(x, z).map(({ center, radii }) => [
      center.addScaledVector(wind, 135),
      radii,
    ])
  const first = cells.map(sample)
  assert.deepEqual([...cells].reverse().map(sample).reverse(), first)
  assert.ok(first.flat().some(([p]) => p.y > 4000))
  assert.ok(first.flat().some(([p]) => p.y < 4000))
  assert.deepEqual(noiseVolume(64), noiseVolume(64))
})
test('a lateral flight changes the nearer bank bearing more than a distant one', () => {
  const cam = new PerspectiveCamera(60, 1.6, 4, 42000)
  const near = formations(0, -2)[0].center,
    far = formations(0, -3)[0].center
  cam.position.y = near.y
  cam.updateMatrixWorld()
  const x = (p) => p.clone().project(cam).x
  const a = x(near),
    b = x(far)
  cam.position.x += 1200
  cam.updateMatrixWorld()
  assert.ok(a - x(near) > b - x(far) && b > x(far))
  cam.rotateY(Math.PI * 2)
  cam.position.x = 0
  cam.updateMatrixWorld()
  assert.ok(Math.abs(a - x(near)) < 1e-9)
})
test('normal flight below 25000 ft and continuous climb taper to 30000 ft', () => {
  assert.equal(taperStart, 7620)
  assert.equal(ceiling, 9144)
  for (const v of [-120, 0, 250]) {
    assert.equal(verticalAcceleration(taperStart, v, 22), 22)
    assert.equal(verticalAcceleration(610, v, 22), 22)
  }
  let last = 22
  for (let y = taperStart + 1; y <= ceiling; y++) {
    const next = verticalAcceleration(y, 150, 22)
    assert.ok(next <= last && last - next < 0.25)
    last = next
  }
  assert.ok(last < 0)
})
function climb(initialHeight, rate) {
  const jet = new Object3D(),
    flight = new Flight()
  jet.position.y = initialHeight
  jet.rotation.x = Math.PI / 2
  const attitude = jet.quaternion.clone()
  flight.speed = 350
  let peak = initialHeight
  for (let i = 0; i < rate * 20; i++) {
    fly(jet, flight, 1 / rate, { boost: true }, () => 0)
    peak = Math.max(peak, jet.position.y)
    assert.ok(jet.quaternion.angleTo(attitude) < 1e-6)
  }
  return { peak, final: jet.position.y, velocity: flight.verticalSpeed }
}
test('boosted vertical entry and overshoot dissipate momentum without rotating', () => {
  const at30 = climb(taperStart, 30),
    at120 = climb(taperStart, 120)
  assert.ok(Math.abs(at30.peak - at120.peak) < 1)
  assert.ok(at30.peak > ceiling - 200 && at30.peak < ceiling + 100)
  const above = climb(ceiling + 100, 60)
  assert.ok(
    above.peak > ceiling + 100 && above.final < ceiling && above.velocity < 0,
  )
})
test('bots cannot sustain an upward velocity above the ceiling', () => {
  for (const initial of [taperStart, ceiling + 100]) {
    let y = initial,
      v = 296,
      peak = y
    for (let i = 0; i < 120 * 60; i++) {
      v = botClimb(y, v, 296, 1 / 120)
      y += v / 120
      peak = Math.max(peak, y)
    }
    assert.ok(peak > initial && y < ceiling)
  }
})
