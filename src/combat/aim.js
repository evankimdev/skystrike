import { Vector3 } from 'three'
import { nose, muzzle } from './rules.js'
const origin = new Vector3(),
  axis = new Vector3(),
  offset = new Vector3()

// Project the same barrel and axis as Rounds.fire through the final view.
// Use depth only to compensate camera parallax, never steer toward a target.
export function gunSight(game, camera, out) {
  const { jet } = game.player
  origin
    .copy(muzzle(game.player))
    .applyQuaternion(jet.quaternion)
    .add(jet.position)
  axis.copy(nose).applyQuaternion(jet.quaternion)
  const reach = game.settings.gunLife * game.settings.gunSpeed
  let range = Math.min(800, reach),
    best = 0.996
  for (const a of game.actors) {
    if (a === game.player || a.dead) continue
    offset.subVectors(a.jet.position, origin)
    const depth = offset.dot(axis)
    if (depth < 12 || depth > reach) continue
    const alignment = depth / offset.length()
    if (alignment > best) {
      range = depth
      best = alignment
    }
  }
  out.copy(origin).addScaledVector(axis, range).project(camera)
  return (
    out.z >= -1 && out.z <= 1 && Math.abs(out.x) <= 1 && Math.abs(out.y) <= 1
  )
}
