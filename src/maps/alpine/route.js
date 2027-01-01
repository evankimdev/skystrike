// World coordinates are never moved. Reflect the original atlas at its
// boundaries to continue flying beyond all four edges without a discontinuity.
export const west = -12288
export const south = -4096
export const width = 24576
export const length = 32768

function fold(value, start, extent) {
  const period = extent * 2
  const offset = (((value - start) % period) + period) % period
  return start + extent - Math.abs(offset - extent)
}
export const valleyDepth = (d) => fold(d, south, length)
export const valleyEast = (x) => fold(x, west, width)

export function terrainSampler(height) {
  return (x, d) => height(valleyEast(x), valleyDepth(d))
}

// Each corner bounds the whole airframe, the 38 m chase boom and nearby
// 32 m terrain cells. Interpolate the upper envelope to avoid stepping at
// cell boundaries. Cache the four corners across the physics substeps.
export function clearanceProfile(sample) {
  function top(x, d) {
    let peak = 0
    for (let i = x - 112; i <= x + 112; i += 16)
      for (let j = d - 112; j <= d + 112; j += 16)
        peak = Math.max(peak, sample(i, j))
    return peak + 44
  }
  let x0, d0, a, b, c, e
  return (x, d) => {
    const left = Math.floor(x / 32) * 32
    const bottom = Math.floor(d / 32) * 32
    if (left !== x0 || bottom !== d0) {
      x0 = left
      d0 = bottom
      a = top(x0, d0)
      b = top(x0 + 32, d0)
      c = top(x0, d0 + 32)
      e = top(x0 + 32, d0 + 32)
    }
    const u = (x - x0) / 32,
      v = (d - d0) / 32
    return (a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v
  }
}
