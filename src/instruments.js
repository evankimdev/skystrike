import { Vector3 } from 'three'

// Map coordinates are metres east (+X), up (+Y), north (-Z).
// One nautical mile is 1852 m; one foot is 0.3048 m.
export const knots = (speed) => Math.round((speed * 3600) / 1852)
export const feet = (height) => Math.round(height / 0.3048)
const nose = new Vector3()
export function heading(quaternion, previous = 0) {
  nose.set(0, 0, -1).applyQuaternion(quaternion)
  // At vertical the nose has no horizontal bearing.
  if (Math.hypot(nose.x, nose.z) < 1e-5) return previous
  return ((Math.atan2(nose.x, -nose.z) * 180) / Math.PI + 360) % 360
}

// Shared inventory until combat simulation exists.
export const stores = { ammo: 480, missiles: 4 }
