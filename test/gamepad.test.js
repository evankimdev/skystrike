import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D } from 'three'
import { GamepadInput, mergeControls } from '../src/gamepad.js'
import { Look, stickLook } from '../src/look.js'
import { Flight, fly } from '../src/flight.js'
import { applyInput } from '../src/match/round.js'

function fake(axes = [], held = [], id = 'Xbox') {
  return {
    index: 0,
    id,
    connected: true,
    mapping: 'standard',
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({
      value: +held.includes(i),
      pressed: held.includes(i),
    })),
  }
}
test('standard buttons combine, one-shot edges do not repeat and reserved buttons do nothing', () => {
  const reader = new GamepadInput()
  for (const [index, key] of [
    [0, 'boost'],
    [1, 'flare'],
    [3, 'camera'],
    [6, 'launch'],
    [7, 'fire'],
    [8, 'board'],
    [9, 'menu'],
    [11, 'back'],
  ]) {
    const p = fake([], [index])
    assert.equal(reader.sample(p)[key], true)
    assert.equal(
      reader.sample(p)[key],
      ['boost', 'fire', 'board', 'back'].includes(key),
    )
    assert.equal(reader.sample(fake())[key], false)
  }
  assert.equal(reader.sample(fake([], [4])).roll, 1)
  assert.equal(reader.sample(fake([], [5])).roll, -1)
  assert.equal(reader.sample(fake([], [2, 10, 12, 13, 14, 15])).active, false)
  const p = reader.sample(
    fake(
      [0.4, 0.5, 0.6, 0.7],
      [0, 1, 3, 4, 5, 6, 7, 8, 9, 11],
      'DualSense Wireless Controller',
    ),
  )
  assert.ok(
    p.ps &&
      p.boost &&
      p.flare &&
      p.camera &&
      p.launch &&
      p.fire &&
      p.board &&
      p.menu &&
      p.back,
  )
  assert.equal(p.roll, 0)
  assert.ok(p.yaw < 0 && p.pitch > 0 && p.lookX > 0 && p.lookY > 0)
})
test('radial drift rejection, diagonal normalization, stick direction and proportional rates', () => {
  const r = new GamepadInput()
  assert.equal(r.sample(fake([0.09, -0.1, 0.08, 0.08])).active, false)
  assert.equal(r.sample(fake([0, -1])).pitch, -1)
  assert.equal(r.sample(fake([-1, 0])).yaw, 1)
  const diag = r.sample(fake([1, 1]))
  assert.ok(Math.abs(Math.hypot(diag.pitch, diag.yaw) - 1) < 0.015)
  for (const [v, expected] of [
    [0.15, 0],
    [0.575, 0.5],
    [1, 1],
  ]) {
    const p = r.sample(fake([0, v]))
    assert.equal(p.pitch, expected)
    const flight = new Flight()
    fly(new Object3D(), flight, 1, p, () => -Infinity)
    assert.equal(flight.pitchVelocity, expected * 35.75)
  }
})
test('trigger hysteresis prevents accidental repeat', () => {
  const r = new GamepadInput(),
    p = fake()
  const sequence = [0, 0.4, 0.32, 0.5, 0.1, 0.62].map((value) => {
    p.buttons[6].value = value
    return r.sample(p).launch
  })
  assert.deepEqual(sequence, [false, true, false, false, false, true])
})
test('keyboard overrides individual axes, remains available on disconnect and gamepad reconnects', () => {
  const r = new GamepadInput(),
    p = fake([0.5, 0.7], [0, 4, 7, 11]),
    input = { flare: 0 }
  mergeControls(input, { pitch: -1 }, false, r.sample(p))
  assert.equal(input.pitch, -1)
  assert.ok(input.fire && input.boost && input.yaw < 0)
  mergeControls(input, {}, false, r.sample(null))
  assert.deepEqual(input, {
    pitch: 0,
    yaw: 0,
    roll: 0,
    boost: false,
    fire: false,
    flare: 0,
  })
  mergeControls(
    input,
    { boost: true },
    true,
    r.sample({ ...p, connected: false }),
  )
  assert.ok(input.boost && input.fire)
  assert.equal(r.sample({ ...p, mapping: '' }), null)
  assert.equal(r.sample(p).roll, 1)
})
test('free look works during rear view in both modes, recenters and retains keyboard rear', () => {
  const view = { look: new Look(), back: false, cockpit: false }
  const r = new GamepadInput()
  for (const rate of [30, 60, 120]) {
    view.look.reset()
    for (let i = 0; i < rate; i++) {
      stickLook(view, r.sample(fake([0, 0, 0.5, -0.5], [11])), 1 / rate)
      view.look.update(1 / rate)
    }
    assert.ok(
      view.back && Math.abs(view.look.yaw + 1.5) < 0.01 && view.look.pitch > 1,
    )
    view.look.update(0.9)
    assert.equal(view.look.transition, null)
    view.look.update(0.65)
    assert.equal(view.look.yaw, 0)
  }
  stickLook(view, r.sample(fake([], [3, 11])), 0.01)
  view.look.update(0.3)
  assert.ok(view.cockpit && view.back)
  stickLook(view, r.sample(fake([0, 0, 1, 1], [3, 11])), 0.1)
  assert.ok(view.cockpit && view.look.yaw < view.look.homeYaw)
  view.look.update(1.6)
  assert.equal(view.look.yaw, view.look.homeYaw)
  view.keyBack = true
  stickLook(view, null, 0.01)
  assert.ok(view.back)
  view.keyBack = false
  stickLook(view, null, 0.01)
  view.look.update(0.3)
  assert.equal(view.look.yaw, 0)
})
test('host receives fractional axes with combat actions and rejects invalid values', () => {
  const a = { input: {}, flares: 6 }
  applyInput(a, [0.375, -0.8125, 1, true, true, true, 1])
  assert.deepEqual(a.input, {
    pitch: 0.375,
    yaw: -0.8125,
    roll: 1,
    boost: true,
    fire: true,
    launch: true,
    flare: 1,
  })
  for (const bad of [NaN, Infinity, -1.1, 1.01, null, '1'])
    applyInput(a, [bad, 0, 0, false, false, false, 0])
  assert.equal(a.input.pitch, 0.375)
})
