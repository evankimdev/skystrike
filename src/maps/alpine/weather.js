import { Vector3 } from 'three'

export const cellSize = 5800
export const wind = new Vector3(6, 0, -2.3)

// Integer cell coordinates define the same formations regardless of traversal
// order, graphics preset or which player hosts the simulation.
export function formations(x, z) {
  let seed = Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ 0x5971fb31
  function rand() {
    seed = (seed + 0x6d2b79f5) | 0
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n)
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
  const result = []
  for (let layer = 0; layer < 2; layer++) {
    if (rand() < (layer ? 0.68 : 0.18)) continue
    const large = rand() < 0.27
    const center = new Vector3(
      (x + rand()) * cellSize,
      layer ? 4400 + rand() * 2300 : 1850 + rand() * 1400,
      (z + rand()) * cellSize,
    )
    const radius = (large ? 1800 : 900) + rand() * 1000
    const height = (layer ? 0.15 : large ? 0.44 : 0.31) * radius
    result.push({
      center,
      radii: new Vector3(radius, height, radius * (0.48 + rand() * 0.5)),
    })
  }
  return result
}

// Periodic 3D fractal noise. Bake once, then let the GPU interpolate the
// density field instead of evaluating octaves at every ray step.
export function noiseVolume(size) {
  const count = size ** 3
  const sum = new Float32Array(count)
  let seed = 287
  for (let n = 4; n <= size; n *= 2) {
    const grid = Float32Array.from({ length: n ** 3 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296 - 0.5
    })
    const step = size / n,
      amplitude = 0.64 * (4 / n) ** 0.79
    const fade = Array.from(
      { length: step },
      (_, i) => (i / step) ** 2 * (3 - (2 * i) / step),
    )
    let index = 0
    for (let z = 0; z < size; z++) {
      const k = Math.floor(z / step),
        f = fade[z % step]
      for (let y = 0; y < size; y++) {
        const j = Math.floor(y / step),
          g = fade[y % step]
        const a = (k * n + j) * n,
          b = (k * n + ((j + 1) % n)) * n
        const c = (((k + 1) % n) * n + j) * n,
          d = (((k + 1) % n) * n + ((j + 1) % n)) * n
        for (let x = 0; x < size; x++) {
          const i = Math.floor(x / step),
            l = (i + 1) % n,
            h = fade[x % step]
          const low =
            (grid[a + i] * (1 - h) + grid[a + l] * h) * (1 - g) +
            (grid[b + i] * (1 - h) + grid[b + l] * h) * g
          const high =
            (grid[c + i] * (1 - h) + grid[c + l] * h) * (1 - g) +
            (grid[d + i] * (1 - h) + grid[d + l] * h) * g
          sum[index++] += amplitude * (low * (1 - f) + high * f)
        }
      }
    }
  }
  return Uint8Array.from(sum, (v) => Math.max(0, Math.min(255, 128 + v * 232)))
}
