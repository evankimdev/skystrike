import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3, Quaternion } from 'three'
import { Flight, flightSettings, fly } from '../src/flight.js'
import { ChaseCamera } from '../src/chase-camera.js'
import { clearanceProfile, terrainSampler } from '../src/maps/alpine/route.js'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const openSky = () => -Infinity
test('pitch remains unrestricted under reduced stall authority at multiple frame rates', () => {
  for (const fps of [24, 30, 60, 144])
    for (const pitch of [-1, 1]) {
      const jet = new Object3D(),
        f = new Flight()
      let inverted = false,
        loop = false
      for (let i = 0; i < fps * 21; i++) {
        fly(jet, f, 1 / fps, { pitch }, openSky)
        const y = jet.up.clone().applyQuaternion(jet.quaternion).y
        if (y < -0.99) inverted = true
        if (inverted && y > 0.99) loop = true
      }
      assert.ok(loop)
      assert.ok(Number.isFinite(f.speed))
    }
})

test('momentum lags the nose and release holds pitch', () => {
  const jet = new Object3D(),
    f = new Flight()
  fly(jet, f, 0.8, { pitch: 1 }, openSky)
  const forward = new Vector3(0, 0, -1).applyQuaternion(jet.quaternion)
  assert.ok(f.velocity.y > 0 && f.velocity.y / f.speed < forward.y - 0.1)
  fly(jet, f, 0.6, {}, openSky)
  const q = jet.quaternion.clone()
  fly(jet, f, 2, { boost: true }, openSky)
  assert.equal(f.pitchVelocity, 0)
  assert.ok(q.equals(jet.quaternion))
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
