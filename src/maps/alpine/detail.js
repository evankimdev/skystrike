import {
  DataTexture,
  RedFormat,
  RepeatWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
} from 'three'

// Periodic value noise with a directional difference for sun-facing facets.
// Only the final single-channel 256² texture is retained.
export function surfaceNoise() {
  const size = 256
  const field = new Float32Array(size * size)
  let seed = 129
  for (let n = 8; n <= size; n *= 2) {
    const grid = Float32Array.from({ length: n * n }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296 - 0.5
    })
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x * n) / size,
          v = (y * n) / size
        const i = Math.floor(u),
          j = Math.floor(v)
        const a = u - i,
          b = v - j
        const next = (i + 1) % n,
          row = ((j + 1) % n) * n
        field[y * size + x] +=
          ((1 - a) * grid[j * n + i] + a * grid[j * n + next]) * (1 - b) +
          ((1 - a) * grid[row + i] + a * grid[row + next]) * b
      }
  }
  const pixels = new Uint8Array(field.length)
  for (let i = 0; i < field.length; i++) {
    const slope = field[i] - field[i % size === 0 ? i + size - 1 : i - 1]
    pixels[i] = Math.min(255, Math.max(0, 128 + field[i] * 48 + slope * 60))
  }
  const texture = new DataTexture(pixels, size, size, RedFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
