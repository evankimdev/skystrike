import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { surfaceNoise } from '../src/maps/alpine/detail.js'
import { forest } from '../src/maps/alpine/forest.js'

test('surface detail is repeatable with a bounded single texture per quality', () => {
  for (const size of [256, 512]) {
    const a = surfaceNoise(size, 4),
      b = surfaceNoise(size, 4)
    assert.equal(a.image.data.byteLength, 4 * size * size)
    assert.deepEqual(a.image.data, b.image.data)
    assert.ok(a.generateMipmaps)
    a.dispose()
    b.dispose()
  }
})

test('forest prioritizes predicted travel, bounds uploads and disposes evicted instances', () => {
  const pixels = new Uint8Array(768 * 1024 * 4)
  for (let i = 1; i < pixels.length; i += 4) pixels[i] = 100
  const ctx = {
    drawImage() {},
    getImageData() {
      return { data: pixels }
    },
  }
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  const scene = new Scene()
  const trees = forest(scene, {}, () => 100, {
    chunkSize: 1024,
    forestRange: 6600,
    vegetationDensity: 1,
    uploadsPerFrame: 1,
  })
  delete globalThis.document
  const load = () => {
    trees.begin()
    const ahead = new Vector3(512, 700, -1536)
    for (const d of [-2048, 1024])
      trees.request({ x: 0, d, key: String(d), distance: 1000 }, ahead, true)
    trees.finish()
    assert.equal(scene.children.length, 1)
    const geo = scene.children[0].geometry
    assert.ok(geo.instanceCount > 0)
    assert.ok(geo.attributes.tree.getZ(0) < -1024)
    return geo
  }
  const original = load()
  let disposed = false
  original.addEventListener('dispose', () => {
    disposed = true
  })
  trees.begin()
  trees.finish()
  assert.ok(disposed)
  assert.equal(scene.children.length, 0)
  assert.deepEqual(load().attributes.tree.array, original.attributes.tree.array)
})
