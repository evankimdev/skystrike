import { valleyDepth, valleyEast } from './route.js'
import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Float32BufferAttribute,
} from 'three'

// Sample the baked forest color once at reduced resolution, off the render path.
export function forest(scene, map, sample, config, material) {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.drawImage(map.image, 0, 0, 768, 1024)
  const pixels = ctx.getImageData(0, 0, 768, 1024).data
  const {
    chunkSize: size,
    forestRange: range,
    vegetationDensity,
    uploadsPerFrame,
  } = config
  const cached = new Map(),
    queue = []
  let epoch = 0
  function plant(x, d) {
    let seed = (x + 12389) * 17389 + d
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const trees = [],
      tones = []
    const spacing = 14 / Math.sqrt(vegetationDensity)
    for (let j = 0; j < size; j += spacing)
      for (let i = 0; i < size; i += spacing) {
        const u = i + random() * spacing,
          v = j + random() * spacing
        if (u >= size || v >= size) continue
        const X = x + u,
          D = d + v
        const p =
          4 *
          (Math.floor((valleyDepth(D) + 4096) / 32) * 768 +
            Math.floor((valleyEast(X) + 12288) / 32))
        const r = pixels[p],
          g = pixels[p + 1],
          b = pixels[p + 2]
        if (
          g < r * 1.14 ||
          g < b * 1.03 ||
          (g > r * 1.45 ? 0.93 : 0.18) < random()
        )
          continue
        const left = Math.floor(X / 16) * 16,
          bottom = Math.floor(D / 16) * 16
        const fx = (X - left) / 16,
          fz = (D - bottom) / 16
        const y =
          (1 - fz) *
            ((1 - fx) * sample(left, bottom) + fx * sample(left + 16, bottom)) +
          fz *
            ((1 - fx) * sample(left, bottom + 16) +
              fx * sample(left + 16, bottom + 16))
        if (y < 10 || y > 1100) continue
        trees.push(X, y, -D, 15 + random() * 23)
        tones.push((0.38 + g / 90) * (0.65 + random() * 0.68))
      }
    if (!tones.length) return
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3),
    )
    geometry.setAttribute(
      'tree',
      new InstancedBufferAttribute(new Float32Array(trees), 4),
    )
    geometry.setAttribute(
      'tint',
      new InstancedBufferAttribute(new Float32Array(tones), 1),
    )
    geometry.instanceCount = tones.length
    const mesh = new Mesh(geometry, material)
    // The parent map tile has already passed the frustum and distance checks.
    mesh.frustumCulled = false
    return mesh
  }
  return {
    begin() {
      epoch++
      queue.length = 0
    },
    request(tile, ahead, visible) {
      const item = cached.get(tile.key)
      if (item) {
        item.epoch = epoch
        if (item.mesh) item.mesh.visible = visible && tile.distance < range
        return
      }
      const predicted = Math.hypot(
        tile.x + size / 2 - ahead.x,
        tile.d + size / 2 + ahead.z,
      )
      if (predicted > range + size && tile.distance > range + size) return
      tile.priority =
        Math.min(tile.distance, predicted * 0.82) + (visible ? 0 : range * 0.5)
      queue.push(tile)
    },
    finish() {
      for (const [key, item] of cached) {
        if (item.epoch === epoch) continue
        if (item.mesh) {
          scene.remove(item.mesh)
          item.mesh.geometry.dispose()
        }
        cached.delete(key)
      }
      queue.sort((a, b) => a.priority - b.priority)
      const deadline = performance.now() + 1.5
      for (const t of queue.slice(0, uploadsPerFrame)) {
        const mesh = plant(t.x, t.d)
        if (mesh) {
          // Submit once on creation, even behind the camera. That makes
          // the upload budget apply to cold buffers on rapid reversals too.
          mesh.visible = true
          scene.add(mesh)
        }
        cached.set(t.key, { mesh, epoch })
        if (performance.now() > deadline) break
      }
    },
  }
}
