import { valleyDepth, valleyEast } from './route.js'
import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Float32BufferAttribute,
} from 'three'
import { pineMaterial } from './materials.js'

// Sample the baked forest color once at reduced resolution, off the render path.
export function forest(map, low) {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.drawImage(map.image, 0, 0, 768, 1024)
  const pixels = ctx.getImageData(0, 0, 768, 1024).data
  const material = pineMaterial()
  return (x, d, ground, step) => {
    const positions = ground.attributes.position.array
    const n = 2048 / step + 1
    let seed = (x + 12389) * 17389 + d
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const trees = [],
      tones = []
    const spacing = low ? 23 : 14
    for (let j = 0; j < 2048; j += spacing)
      for (let i = 0; i < 2048; i += spacing) {
        const u = i + random() * spacing,
          v = j + random() * spacing
        if (u >= 2048 || v >= 2048) continue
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
        // Interpolate on the exact LOD triangle under the tree.
        let fx = u / step,
          fz = v / step
        const a = 3 * (Math.floor(fz) * n + Math.floor(fx)) + 1
        fx %= 1
        fz %= 1
        const y =
          fx + fz < 1
            ? positions[a] * (1 - fx - fz) +
              positions[a + 3] * fx +
              positions[a + 3 * n] * fz
            : positions[a + 3 * n + 3] * (fx + fz - 1) +
              positions[a + 3] * (1 - fz) +
              positions[a + 3 * n] * (1 - fx)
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
}
