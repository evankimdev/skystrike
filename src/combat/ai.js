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
  if (target && !opening) {
    const range = pos.distanceTo(target.jet.position)
    if (range < 165 && !a.breakTime) a.breakTime = 2.7
    for (const r of game.shots.pool) {
      if (
        r.life > 0 &&
        r.target === a &&
        r.pos.distanceToSquared(pos) < 430 ** 2
      )
        a.evade = 1.3
    }
    if (a.evade > 0) {
      if (game.incoming(a)) game.deploy(a)
      desired.copy(right).multiplyScalar(a.id % 2 ? 1 : -1)
      desired.y = 0.44
    } else if (a.breakTime > 0) {
      desired.y = 0.2
    } else {
      desired
        .subVectors(target.jet.position, pos)
        .addScaledVector(target.velocity, range / s.gunSpeed)
        .normalize()
      const aligned = desired.dot(forward)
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
  // Sample both the current and intended paths before committing to a turn.
  let high = game.height(pos.x, -pos.z)
  for (const d of [110, 260, 460, 680])
    for (const path of [forward, desired]) {
      high = Math.max(
        high,
        game.height(pos.x + path.x * d, -pos.z - path.z * d),
      )
    }
  if (high + 140 > pos.y)
    desired.y = Math.max(desired.y, Math.min(2, (high + 180 - pos.y) / 260))
  desired.normalize()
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
