// Mirror the unobstructed part of the valley at tile boundaries, before
// the terminal ridge. Terrain, surface color and tree placement share this fold.
export const start = -4096
export const end = 18432
export const period = 2 * (end - start)
export function valleyDepth(d) {
  return (
    end - Math.abs(((((d - start) % period) + period) % period) - period / 2)
  )
}

// With pitch-only controls, X is constant. Precompute a conservative envelope
// along that line using the vertices of both near terrain LODs. The 80 m
// neighborhood covers the chase rig, the model and the 32 m low-quality cells.
export function clearanceProfile(sample, x) {
  const heights = new Float32Array((end - start) / 16 + 1)
  for (let i = 0; i < heights.length; i++) {
    const depth = start + i * 16
    let top = 0
    for (let dx = -48; dx <= 48; dx += 16) {
      for (let dz = -80; dz <= 80; dz += 16) {
        top = Math.max(top, sample(Math.round(x / 16) * 16 + dx, depth + dz))
      }
    }
    heights[i] = top + 44
  }
  // Limit the slope of the safety floor without lowering any crest.
  for (let i = 1; i < heights.length; i++)
    heights[i] = Math.max(heights[i], heights[i - 1] - 8)
  for (let i = heights.length - 2; i >= 0; i--)
    heights[i] = Math.max(heights[i], heights[i + 1] - 8)
  return (depth) => {
    const row = (valleyDepth(depth) - start) / 16
    const i = Math.min(Math.floor(row), heights.length - 2)
    return heights[i] + (row - i) * (heights[i + 1] - heights[i])
  }
}
