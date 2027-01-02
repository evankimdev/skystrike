import { botClimb } from '../airspace.js'
import { Matrix4, Vector3, Quaternion, MathUtils } from 'three'
import { nose } from './rules.js'
import { clearPath } from './weapons.js'
const desired = new Vector3(),
  forward = new Vector3(),
  goal = new Quaternion(),
  up = new Vector3(0, 1, 0)
const basis = new Matrix4(),
  origin = new Vector3()
const right = new Vector3(),
  roll = new Quaternion()
export function pilot(a, game, dt) {
  const s = game.settings,
    pos = a.jet.position
  a.breakTime = Math.max(0, a.breakTime - dt)
  a.evade = Math.max(0, a.evade - dt)
  a.burst -= dt
  // Commit for a few seconds. Reset the engagement after a close pass
  // or prolonged pursuit so two equal-rate opponents don't orbit forever.
  if (!a.prey || a.prey.dead || a.commit <= 0) {
    if (a.prey && !a.prey.dead) a.breakTime = 3.1
    let nearest = Infinity
    a.prey = null
    for (const other of game.actors) {
      if (a === other || other.dead) continue
      const d =
        pos.distanceToSquared(other.jet.position) * (other.id === 0 ? 0.72 : 1)
      if (d < nearest) {
        nearest = d
        a.prey = other
      }
    }
    a.commit = 9 + (a.id % 4)
  }
  a.commit -= dt
  forward.copy(nose).applyQuaternion(a.jet.quaternion)
  right.crossVectors(forward, up).normalize()
  desired.copy(forward)
  const target = a.prey
  let shoot = false,
    launch = false
  const opening = a.age < s.spawnLookahead
  const ground = Math.max(0, game.height(pos.x, -pos.z))
  const clearance = s.botClearances[(a.id - 1) % s.botClearances.length]
  const band =
    ground +
    clearance +
    Math.min(170, clearance * 0.25) * Math.sin(a.age * 0.28 + a.id * 2)
  const correction = MathUtils.clamp((band - pos.y) / 900, -0.55, 0.46)
  if (!opening) desired.y = correction
  if (target && !opening) {
    const range = pos.distanceTo(target.jet.position)
    if (range < 165 && !a.breakTime) a.breakTime = 2.7
    let burst = false
    for (const r of game.shots.pool) {
      if (
        r.life > 0 &&
        r.target === a &&
        r.pos.distanceToSquared(pos) < 430 ** 2
      ) {
        // One defensive decision per incoming missile, even if diversion fails.
        if (!r.countered) {
          r.countered = true
          burst = true
        }
        a.evade = 1.3
      }
    }
    if (a.evade > 0) {
      if (burst) game.deploy(a)
      desired.copy(right).multiplyScalar(a.id % 2 ? 1 : -1)
      desired.y = pos.y > band && pos.y - ground > 400 ? -0.38 : 0.38
    } else if (a.breakTime > 0) {
      desired.y = correction
    } else {
      desired
        .subVectors(target.jet.position, pos)
        .addScaledVector(target.velocity, range / s.gunSpeed)
        .normalize()
      const aligned = desired.dot(forward)
      // Pursue directly for a firing pass. Recover the preferred clearance
      // during repositioning, long chases and climbs far above the fight.
      const recovery = Math.max(
        0.65 * MathUtils.smoothstep(range, 650, 1900),
        0.65 * (1 - MathUtils.smoothstep(aligned, 0.3, 0.96)),
        MathUtils.smoothstep(pos.y - band, 700, 1800),
      )
      desired.y = MathUtils.lerp(desired.y, correction, recovery)
      if (
        a.age > 5 &&
        range < s.botRange &&
        aligned > 0.997 &&
        clearPath(pos, target.jet.position, game.height)
      ) {
        if (a.burst <= -s.botPause) a.burst = s.botBurst
        shoot = a.burst > 0
      }
      launch =
        a.age > 8 &&
        a.target === target &&
        a.lock >= 1 &&
        range > 400 &&
        range < 1450 &&
        a.age > a.nextLaunch
    }
  }
  // Check the path through the turn and reserve pull-up room for dives.
  desired.normalize()
  let climb = -0.68
  const reserve = 150 + Math.max(0, -a.velocity.y) * 0.9
  for (const path of [forward, desired]) {
    const len = Math.max(0.01, Math.hypot(path.x, path.z))
    for (let d = 80; d <= 1120; d += 80) {
      const terrain = game.height(
        pos.x + (path.x * d) / len,
        -pos.z - (path.z * d) / len,
      )
      const slope = (terrain + reserve - pos.y) / Math.max(100, d - 160)
      climb = Math.max(climb, slope)
    }
  }
  const minPitch = climb / Math.hypot(1, climb)
  if (desired.y < minPitch) {
    desired.y = 0
    desired.normalize().multiplyScalar(Math.sqrt(1 - minPitch * minPitch))
    desired.y = minPitch
  }
  goal.setFromRotationMatrix(basis.lookAt(origin, desired, up))
  const bank = MathUtils.clamp(-right.dot(desired) * 1.2, -1, 1)
  goal.multiply(roll.setFromAxisAngle(back, bank))
  a.jet.quaternion.rotateTowards(goal, s.botTurn * dt)
  // Close distant gaps at pursuit speed, then slow for the pass.
  const pursuit =
    target && !opening
      ? MathUtils.smoothstep(pos.distanceTo(target.jet.position), 600, 1500)
      : 0
  const speed =
    a.evade || a.breakTime
      ? s.botSpeed * 1.25
      : MathUtils.lerp(s.botSpeed, s.pursuitSpeed, pursuit)
  const previousClimb = a.velocity.y
  a.velocity.copy(nose).applyQuaternion(a.jet.quaternion).multiplyScalar(speed)
  a.velocity.y = botClimb(pos.y, previousClimb, a.velocity.y, dt)
  pos.addScaledVector(a.velocity, dt)
  if (shoot) game.shots.fire(a, false, game)
  if (launch && game.shots.fire(a, true, game)) a.nextLaunch = a.age + 10
}
const back = new Vector3(0, 0, 1)
