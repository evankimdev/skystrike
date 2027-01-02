import { Vector3 } from 'three'
import { nose } from './rules.js'
import { taperStart } from '../airspace.js'
import { flightSettings } from '../flight.js'

const vertical = new Vector3(0, 1, 0)
const heading = new Vector3(),
  offset = new Vector3(),
  relative = new Vector3()

// Include the initial flight path, not just the cell below the fuselage.
function safeHeight(game, pos, dir) {
  let top = 0
  for (let d = 0; d <= 1792; d += 32) {
    top = Math.max(top, game.height(pos.x + d * dir.x, -pos.z - d * dir.z))
  }
  return Math.max(pos.y, top + game.settings.spawnClearance)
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

// Fit into the nearest free altitude band. Scan outward in both directions
// so a full group need not keep ratcheting up toward the ceiling.
function altitude(point, preferred, floor, active, gap, last) {
  const base = Math.max(floor, Math.min(taperStart - gap, preferred))
  for (let step = 0; step <= active.length * 2 + 3; step++) {
    for (const sign of [1, -1]) {
      const y = base + sign * step * (gap + 1)
      if (y < floor || y > Math.max(floor + gap * active.length, taperStart))
        continue
      if (last && Math.abs(y - last.y) < 80) continue
      if (active.every((b) => Math.abs(y - b.jet.position.y) >= gap)) {
        point.y = y
        return true
      }
    }
  }
  return false
}

export function spawn(game, a, reserved) {
  const active =
    reserved ?? game.actors.filter((b) => b !== a && !b.dead && !b.inactive)
  const s = game.settings
  // Remember only accepted placements, even if a search is retried.
  const recent = a.spawnHistory.filter((p) => p.generation !== a.generation)
  const last = recent.at(-1)
  const anchor = cluster(active)
  const center =
    anchor?.jet.position ?? (a.generation ? a.jet.position : game.spawn)
  const phase = (game.phase ?? 0) + a.generation * 2.4 + (a.slot ?? a.id) * 1.71
  const point = new Vector3(),
    direction = new Vector3(),
    velocity = new Vector3()
  const speed = a.id && !a.human ? s.botSpeed : flightSettings.cruiseSpeed
  const threats = game.shots.pool.filter((r) => r.life > 0)
  const preferred = Math.max(700, center.y) + 260 * Math.sin(phase * 2.7)
  let best = -Infinity,
    bestYaw = 0
  const chosen = new Vector3()
  const rings = anchor
    ? [1650, 2250, 3100, 4600, 6300]
    : last
      ? [1200, 1900, 2700, 3600]
      : [300]
  // Search wider rings only if the inner approaches are occupied.
  for (const radius of rings) {
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8 + phase
      point
        .set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius)
        .add(center)
      if (
        recent.some(
          (p) =>
            Math.hypot(point.x - p.x, point.z - p.z) < s.spawnReuseDistance,
        )
      )
        continue
      if (
        active.some(
          (b) =>
            Math.hypot(point.x - b.jet.position.x, point.z - b.jet.position.z) <
            s.spawnSeparation,
        )
      )
        continue
      for (const side of [-1, 1]) {
        const yaw = angle + side * (0.72 + 0.22 * Math.sin(phase + i))
        if (last && Math.cos(yaw - last.yaw) > Math.cos((25 * Math.PI) / 180))
          continue
        direction.copy(nose).applyAxisAngle(vertical, yaw)
        velocity.copy(direction).multiplyScalar(speed)
        let score = -radius - i * 0.01
        // Rotate preference among equally safe approaches to a stationary fight.
        if (last) score += 400 * Math.cos(angle - phase)
        let unsafe = false
        for (const b of active) {
          offset.subVectors(point, b.jet.position)
          offset.y = 0
          const d = offset.length()
          if (d < s.radarRange) score += 350
          const forward = heading.copy(nose).applyQuaternion(b.jet.quaternion)
          const alignment = offset.dot(forward) / d
          const facing = -offset.dot(direction) / d
          if (
            (alignment > 0.7 && facing > 0.7) ||
            (forward.dot(direction) < -0.94 &&
              Math.min(alignment, facing) > 0.55)
          ) {
            unsafe = true
            break
          }
          if (d < s.lockRange && alignment > 0.9) score -= 12000
          score -=
            600 * Math.abs(alignment) + 450 * Math.abs(forward.dot(direction))
          relative.copy(velocity).sub(b.velocity)
          if (!b.velocity.lengthSq())
            relative.addScaledVector(
              forward,
              -(b.id && !b.human ? s.botSpeed : flightSettings.cruiseSpeed),
            )
          relative.y = 0
          if (closestPass(offset, relative, s.spawnLookahead) < s.spawnPass) {
            unsafe = true
            break
          }
        }
        if (unsafe || score <= best) continue
        point.y = 0
        const floor = safeHeight(game, point, direction)
        if (!altitude(point, preferred, floor, active, s.spawnVertical, last))
          continue
        score -= 0.7 * Math.abs(point.y - preferred)
        for (const r of threats) {
          offset.subVectors(point, r.pos)
          relative.copy(velocity).addScaledVector(r.dir, -r.speed)
          if (closestPass(offset, relative, Math.min(2, r.life)) < 150)
            score -= 25000
        }
        if (score > best) {
          best = score
          chosen.copy(point)
          bestYaw = yaw
        }
      }
    }
    if (best > -6000 && radius >= 3100) break
  }
  if (best === -Infinity) return false
  recent.push({
    x: chosen.x,
    y: chosen.y,
    z: chosen.z,
    yaw: bestYaw,
    generation: a.generation,
  })
  a.spawnHistory = recent.slice(-s.spawnHistory)
  a.jet.position.copy(chosen)
  a.jet.rotation.set(0, bestYaw, 0)
  return true
}
