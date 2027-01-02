import { MathUtils } from 'three'

export const taperStart = 25000 * 0.3048
export const ceiling = 30000 * 0.3048

// Blend away upward force and dissipate climb energy over the top 5000 ft.
// A descending pilot retains full negative acceleration and steering.
export function verticalAcceleration(height, speed, acceleration) {
  if (height <= taperStart) return acceleration
  const loss = MathUtils.smoothstep(height, taperStart, ceiling)
  return (
    acceleration -
    loss * (Math.max(0, acceleration) + 0.49 * Math.max(0, speed)) -
    9.81 * loss ** 4
  )
}

// AI steering specifies velocity directly. Integrate the same limits against
// the change it requests, instead of resetting climb speed every tick.
export function botClimb(height, previous, desired, dt) {
  if (height <= taperStart) return desired
  const request = (desired - previous) / dt
  const limited = verticalAcceleration(height, previous, Math.min(request, 65))
  return previous + dt * limited
}
