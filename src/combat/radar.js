// Both north-up instruments use horizontal world distance in metres.
export function radarPoint(point, origin, contact, range, radius) {
  const x = contact.x - origin.x,
    z = contact.z - origin.z
  point.set((radius * x) / range, (radius * z) / range)
  return x * x + z * z <= range * range
}
