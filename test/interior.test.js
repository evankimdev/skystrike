import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The runtime bindings depend on these GLB names and local axes.
test('interior GLB supplies the camera, instruments and both canopy faces', () => {
  const file = readFileSync(
    new URL('../F16C_Block50_Interior.glb', import.meta.url),
  )
  assert.equal(file.toString('ascii', 0, 4), 'glTF')
  assert.equal(file.readUInt32LE(8), file.length)
  const { nodes } = JSON.parse(
    file.toString('utf8', 20, 20 + file.readUInt32LE(12)),
  )
  const named = (name) => nodes.find((n) => n.name === name)
  assert.deepEqual(named('Pilot_Eye').translation, [0, 0.92, -3.98])
  const cabin = named('Cockpit_Interior').children.map((i) => nodes[i])
  for (const name of ['MFD_Left', 'MFD_Right', 'HUD_Glass']) {
    assert.ok(cabin.includes(named(name)))
    assert.equal(named(name).extras.flipY, false)
  }
  for (const name of [
    'Airspeed_Needle',
    'Altitude_Needle',
    'Vertical_Speed_Needle',
    'Heading_Indicator',
    'Attitude_Indicator',
  ]) {
    assert.equal(named(name).extras.localRotationAxes, 'Z')
  }
  for (const name of [
    'Control_Stick',
    'Throttle',
    'Canopy_Inside',
    'Tinted canopy',
    'Airframe',
  ])
    assert.ok(Number.isInteger(named(name).mesh))
})
