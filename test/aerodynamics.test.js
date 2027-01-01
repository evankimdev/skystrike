import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D } from 'three'
import { Flight, fly } from '../src/flight.js'
const sky = () => -Infinity

test('level trim, banked lift and inverted sink without leveling', () => {
  for (const bank of [0, 60, -60, 180]) {
    const jet = new Object3D(),
      f = new Flight()
    jet.rotateZ((bank * Math.PI) / 180)
    fly(jet, f, 6, {}, sky)
    if (bank === 0) {
      assert.ok(Math.abs(jet.position.y) < 1e-6)
      assert.equal(f.speed, 235)
    } else if (bank === 180) {
      assert.ok(f.verticalSpeed < -10 && jet.position.y < -55)
      assert.ok(jet.up.clone().applyQuaternion(jet.quaternion).y < -0.999)
    } else {
      assert.ok(-Math.sign(bank) * jet.position.x > 100)
      assert.ok(
        Math.abs(jet.up.clone().applyQuaternion(jet.quaternion).y - 0.5) < 1e-6,
      )
    }
  }
})

test('vertical climb crosses zero speed and falls without pitching itself down', () => {
  const jet = new Object3D(),
    f = new Flight()
  jet.rotateX(Math.PI / 2)
  fly(jet, f, 80, {}, sky)
  assert.ok(f.speed < 5 && !f.stalled)
  const peak = jet.position.y
  fly(jet, f, 10, {}, sky)
  assert.ok(f.velocity.y < 0 && jet.position.y < peak)
  assert.ok(f.stalled && jet.rotation.x > 1.56)
})

test('full pitch at cruise tracks the flight path without early stalls', () => {
  for (const pitch of [-1, 1]) {
    const jet = new Object3D(),
      f = new Flight()
    for (let i = 0; i < 720; i++) {
      fly(jet, f, 1 / 60, { pitch }, sky)
      assert.ok(!f.stalled && f.speed > 180 && Math.abs(f.alpha) < 18)
    }
  }
})

test('low-speed pull stalls, sinks and responds to unloading and power', () => {
  const jet = new Object3D(),
    f = new Flight()
  f.speed = 65
  fly(jet, f, 1.5, { pitch: 1 }, sky)
  assert.ok(f.stalled && f.alpha > 24 && f.authority < 0.9)
  fly(jet, f, 1, { pitch: -1 }, sky)
  fly(jet, f, 0.5, { pitch: -1, boost: true }, sky)
  assert.ok(!f.stalled && Math.abs(f.alpha) < 17 && f.speed > 100)
  const slow = new Flight()
  slow.speed = 45
  fly(new Object3D(), slow, 1, {}, sky)
  assert.ok(slow.velocity.y < -4)
})

test('terrain contact removes downward momentum without forcing pitch', () => {
  const jet = new Object3D(),
    f = new Flight()
  jet.position.y = 100
  jet.rotateX(-0.4)
  fly(jet, f, 2, {}, () => 44)
  assert.equal(jet.position.y, 44)
  assert.equal(f.velocity.y, 0)
  assert.ok(Math.abs(jet.rotation.x + 0.4) < 1e-6)
})
