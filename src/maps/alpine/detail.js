import {
  DataTexture,
  RGBAFormat,
  RepeatWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
} from 'three'

// Periodic value noise with a directional difference for sun-facing facets.
// Pack height, tangent normal and fine mineral variation into one mip chain.
export function surfaceNoise(size, anisotropy) {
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
  const pixels = new Uint8Array(field.length * 4)
  for (let i = 0; i < field.length; i++) {
    const dx = field[i] - field[i % size === 0 ? i + size - 1 : i - 1]
    const dy = field[i] - field[(i + field.length - size) % field.length]
    const scale = 115 / Math.sqrt(1 + dx * dx + dy * dy)
    pixels[i * 4] = Math.min(255, Math.max(0, 128 + field[i] * 58))
    pixels[i * 4 + 1] = 128 + dx * scale
    pixels[i * 4 + 2] = 128 + dy * scale
    pixels[i * 4 + 3] = Math.min(255, Math.max(0, 128 + 78 * (dx - dy)))
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.anisotropy = anisotropy
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
