import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3, Quaternion } from 'three'
import { Flight, flightSettings, fly } from '../src/flight.js'
import { ChaseCamera } from '../src/chase-camera.js'
import { clearanceProfile, terrainSampler } from '../src/maps/alpine/route.js'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const openSky = () => -Infinity
test('pitch loops close at 24, 30, 60 and 144 FPS in both directions', () => {
  for (const fps of [24, 30, 60, 144])
    for (const pitch of [-1, 1]) {
      const plane = new Object3D()
      const flight = new Flight({
        ...flightSettings,
        pitchRate: 60,
        gravity: 0,
      })
      // Start at the rate limit to isolate the geometry of a complete loop.
      flight.pitchVelocity = pitch * 60
      for (let i = 0; i < 6 * fps; i++) {
        fly(plane, flight, 1 / fps, { pitch }, openSky)
        if (i + 1 === fps * 3) {
          assert.ok(
            Math.abs(plane.position.y - (pitch * 2 * 235) / (Math.PI / 3)) <
              0.01,
          )
          assert.ok(
            plane.up.clone().applyQuaternion(plane.quaternion).y < -0.9999,
          )
        }
      }
      assert.ok(plane.position.length() < 1e-6)
      assert.ok(Math.abs(plane.quaternion.w) > 0.999999)
    }
})

test('after braking, release preserves local pitch and boost travels along the nose', () => {
  const plane = new Object3D()
  const flight = new Flight({ ...flightSettings, pitchRate: 45 })
  fly(plane, flight, 1, { pitch: -1 }, openSky)
  fly(plane, flight, 0.6, {}, openSky)
  assert.equal(flight.pitchVelocity, 0)
  const q = plane.quaternion.clone()
  const before = flight.distance
  const origin = plane.position.clone()
  fly(plane, flight, 2, { pitch: 0, boost: true }, openSky)
  assert.ok(q.equals(plane.quaternion))
  const expected = new Vector3(0, 0, before - flight.distance).applyQuaternion(
    q,
  )
  assert.ok(plane.position.sub(origin).distanceTo(expected) < 1e-6)
})

test('chase transform remains constant through vertical and inverted flight', () => {
  const chase = new ChaseCamera(),
    plane = new Object3D()
  chase.update(plane)
  const original = chase.camera.quaternion.clone()
  for (let i = 0; i <= 360; i++) {
    plane.rotation.x = (i * Math.PI) / 180
    chase.update(plane)
    const local = new Quaternion()
      .copy(plane.quaternion)
      .invert()
      .multiply(chase.camera.quaternion)
    assert.ok(local.angleTo(original) < 1e-6)
    assert.ok(
      plane
        .worldToLocal(chase.camera.position.clone())
        .distanceTo(new Vector3(0, 10.1, 36.2)) < 1e-6,
    )
  }
})

test('boosted dive and reversed flight respect actual terrain without auto-leveling', () => {
  const data = new Int16Array(
    gunzipSync(
      readFileSync(new URL('../src/maps/alpine/height.bin', import.meta.url)),
    ).buffer,
  )
  for (let i = 0; i < data.length; i++) if (i % 1537) data[i] += data[i - 1]
  const sample = terrainSampler(
    (x, d) => data[((d + 4096) / 16) * 1537 + (x + 12288) / 16] * 0.5,
  )
  const floor = clearanceProfile(sample)
  for (const direction of [-1, 1])
    for (const azimuth of [0, 1.1, -1.45]) {
      const plane = new Object3D(),
        flight = new Flight()
      plane.position.set(510, 745, 0)
      plane.rotateY(azimuth)
      plane.rotateX(direction === 1 ? -Math.PI / 4 : (-3 * Math.PI) / 4)
      const q = plane.quaternion.clone()
      for (let i = 0; i < 1000; i++) {
        fly(plane, flight, 0.15, { boost: true, pitch: 0 }, floor)
        const d = -plane.position.z
        assert.ok(plane.position.y >= floor(plane.position.x, d))
        assert.ok(
          plane.position.y >=
            sample(
              Math.round(plane.position.x / 16) * 16,
              Math.round(d / 16) * 16,
            ) +
              44,
        )
        assert.ok(q.equals(plane.quaternion))
      }
    }
})
