import { Vector3 } from 'three'
import { nose } from './rules.js'
import { flightSettings } from '../flight.js'

const vertical = new Vector3(0, 1, 0)
const heading = new Vector3(),
  offset = new Vector3(),
  relative = new Vector3()

// Include the initial flight path, not just the cell below the fuselage.
function safeHeight(game, pos, dir) {
  let top = 0
  for (let d = 0; d <= 800; d += 32) {
    top = Math.max(top, game.height(pos.x + d * dir.x, -pos.z - d * dir.z))
  }
  return Math.max(pos.y, top + game.settings.spawnClearance)
}

function opening(game, a) {
  const pos = a.jet.position
  if (a.human) {
    const angle = ([0, 2, 1, 3][a.slot] * Math.PI) / 2
    pos.set(14, 0, 620).applyAxisAngle(vertical, angle).add(game.spawn)
    a.jet.rotation.set(0, angle, 0)
  } else if (a.id) {
    // Six distinct lanes around the initial player, away from the gun line.
    const angle = (a.id * Math.PI) / 3 + 0.45
    pos.set(Math.sin(angle) * 1400, 0, Math.cos(angle) * 1400).add(game.spawn)
    a.jet.rotation.set(0, angle + 0.24, 0)
  } else {
    pos.copy(game.spawn)
    a.jet.quaternion.copy(game.attitude)
  }
  pos.y = safeHeight(
    game,
    pos,
    heading.copy(nose).applyQuaternion(a.jet.quaternion),
  )
}

// Use a real aircraft at the center of the busiest group. Averaging all
// positions would put a spawn in empty space between separate fights.
function cluster(active) {
  let best,
    highest = -1
  for (const a of active) {
    let score = 0
    for (const b of active) {
      const distance = a.jet.position.distanceTo(b.jet.position)
      score += Math.max(0, 1 - distance / 4000)
    }
    if (score > highest) {
      highest = score
      best = a
    }
  }
  return best
}

function closestPass(delta, velocity, seconds) {
  const t = Math.min(
    seconds,
    Math.max(0, -delta.dot(velocity) / Math.max(1, velocity.lengthSq())),
  )
  return delta.addScaledVector(velocity, t).length()
}

export function spawn(game, a) {
  if (!a.generation) return opening(game, a)
  const active = game.actors.filter((b) => b !== a && !b.dead && !b.inactive)
  const anchor = cluster(active)
  if (!anchor) {
    // A simultaneous wipe leaves no live target. Restart near the last fight.
    const pos = a.jet.position
    a.jet.rotation.set(0, 0, 0)
    pos.y = safeHeight(game, pos, nose)
    return
  }
  const center = anchor.jet.position
  const point = new Vector3(),
    direction = new Vector3(),
    velocity = new Vector3()
  const speed =
    a.id && !a.human ? game.settings.botSpeed : flightSettings.cruiseSpeed
  const threats = game.shots.pool.filter((r) => r.life > 0)
  let best = -Infinity
  for (const radius of [1650, 2250, 3100]) {
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8 + a.generation * 2.4 + a.id * 0.7
      point
        .set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius)
        .add(center)
      // Enter across the fight instead of flying directly into the anchor.
      const yaw = angle + 0.31
      direction.copy(nose).applyAxisAngle(vertical, yaw)
      point.y = safeHeight(game, point, direction)
      velocity.copy(direction).multiplyScalar(speed)
      let score = -radius - 0.7 * (point.y - center.y)
      for (const b of active) {
        offset.subVectors(point, b.jet.position)
        const d = offset.length()
        if (d < game.settings.spawnSeparation) score -= 100000
        if (d < game.settings.radarRange) score += 350
        const forward = heading.copy(nose).applyQuaternion(b.jet.quaternion)
        const alignment = offset.dot(forward) / Math.max(1, d)
        if (d < game.settings.lockRange && alignment > 0.9) score -= 12000
        score -= 600 * Math.abs(alignment)
        relative.copy(velocity).sub(b.velocity)
        if (!b.velocity.lengthSq())
          relative.addScaledVector(forward, -flightSettings.cruiseSpeed)
        if (closestPass(offset, relative, 3) < 400) score -= 20000
      }
      for (const r of threats) {
        offset.subVectors(point, r.pos)
        relative.copy(velocity).addScaledVector(r.dir, -r.speed)
        if (closestPass(offset, relative, Math.min(2, r.life)) < 150)
          score -= 25000
      }
      if (score > best) {
        best = score
        a.jet.position.copy(point)
        a.jet.rotation.set(0, yaw, 0)
      }
    }
  }
}
