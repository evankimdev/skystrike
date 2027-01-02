import { Vector3, Quaternion, MathUtils } from 'three'
import { impact, damage, mounts, muzzle, nose } from './rules.js'
const dir = new Vector3(),
  offset = new Vector3(),
  aim = new Vector3(),
  start = new Vector3(),
  turn = new Quaternion(),
  point = new Vector3()
export function clearPath(a, b, height) {
  const n = Math.ceil(a.distanceTo(b) / 48)
  for (let i = 1; i < n; i++) {
    point.lerpVectors(a, b, i / n)
    if (point.y <= height(point.x, -point.z)) return false
  }
  return true
}
export function acquire(actor, game, dt) {
  const s = game.settings
  dir.copy(nose).applyQuaternion(actor.jet.quaternion)
  let best = null,
    score = -Infinity
  for (const other of game.actors) {
    if (other === actor || other.dead || !actor.missiles) continue
    offset.subVectors(other.jet.position, actor.jet.position)
    const range = offset.length(),
      cos = dir.dot(offset.normalize())
    if (range > s.lockRange || cos < Math.cos(MathUtils.degToRad(s.lockCone)))
      continue
    const rank =
      cos - (range / s.lockRange) * 0.035 + (other === actor.target ? 0.012 : 0)
    if (
      rank > score &&
      clearPath(actor.jet.position, other.jet.position, game.height)
    ) {
      best = other
      score = rank
    }
  }
  actor.lock =
    best && actor.target === best
      ? Math.min(1, actor.lock + dt / s.lockTime)
      : 0
  actor.target = best
}

export class Rounds {
  constructor(capacity = 256) {
    this.pool = Array.from({ length: capacity }, () => ({
      life: 0,
      pos: new Vector3(),
      dir: new Vector3(),
    }))
  }
  fire(a, missile, game) {
    const s = game.settings
    if (
      a.dead ||
      (missile
        ? !a.missiles ||
          a.launch > 0 ||
          a.lock < 1 ||
          !a.target ||
          a.target.dead
        : !a.ammo || a.gun > 1e-8)
    )
      return false
    const r = this.pool.find((p) => p.life <= 0)
    if (!r) return false
    r.owner = a
    r.missile = missile
    r.age = 0
    r.dir.copy(nose).applyQuaternion(a.jet.quaternion)
    r.pos
      .copy(missile ? mounts[s.missiles - a.missiles] : muzzle(a))
      .applyQuaternion(a.jet.quaternion)
      .add(a.jet.position)
    if (missile) {
      r.life = s.missileLife
      r.target = a.target
      r.countered = false
      r.generation = r.target.generation
      r.speed = Math.min(s.missileSpeed, Math.max(180, a.velocity.length()))
      r.dir
        .addScaledVector(
          offset.set(0, -1, 0).applyQuaternion(a.jet.quaternion),
          0.12,
        )
        .normalize()
      a.missiles--
      a.launch = s.launchDelay
      a.lock = 0
      game.event('launch', r.pos, a)
    } else {
      r.target = null
      r.life = s.gunLife
      r.speed = s.gunSpeed
      a.ammo--
      a.gun = 1 / s.gunRate
      a.flash = 0.045
      game.event('gun', r.pos, a)
    }
    return true
  }
  step(dt, game) {
    const s = game.settings
    for (const r of this.pool) {
      if (r.life <= 0) continue
      start.copy(r.pos)
      r.age += dt
      r.life -= dt
      if (r.missile) {
        const t = r.target
        if (t && (t.dead || r.generation !== t.generation)) r.target = null
        if (r.target && r.age > 0.14) {
          aim.subVectors(t.jet.position, r.pos)
          aim
            .addScaledVector(
              t.velocity,
              Math.min(
                0.35,
                aim.length() /
                  Math.max(1, s.missileSpeed - t.velocity.dot(r.dir)),
              ),
            )
            .normalize()
          turn.setFromUnitVectors(r.dir, aim)
          const angle = 2 * Math.acos(Math.min(1, turn.w))
          if (angle > s.missileTurn * dt)
            turn.slerp(identity, 1 - (s.missileTurn * dt) / angle)
          if (angle > MathUtils.degToRad(s.seekerCone)) r.target = null
          else r.dir.applyQuaternion(turn).normalize()
        }
        r.speed = Math.min(s.missileSpeed, r.speed + dt * 415)
        if (Math.floor(r.age * 30) !== Math.floor((r.age - dt) * 30))
          game.event('trail', start, r.owner)
      }
      r.pos.addScaledVector(r.dir, r.speed * dt)
      let victim = null,
        first = Infinity
      for (const a of game.actors) {
        if (a === r.owner || a.dead) continue
        const hit = impact(start, r.pos, a)
        if (hit < first) {
          first = hit
          victim = a
        }
      }
      if (victim) r.pos.lerpVectors(start, r.pos, first)
      const ground = r.pos.y <= game.height(r.pos.x, -r.pos.z)
      const proximity =
        r.target && r.pos.distanceToSquared(r.target.jet.position) < 49
      if (ground || victim || proximity || r.life <= 0) {
        r.life = 0
        if (r.missile) {
          game.event('blast', r.pos, r.owner)
          for (const a of game.actors) {
            const d = a.jet.position.distanceTo(r.pos)
            if (!a.dead && d < s.blastRadius)
              damage(
                a,
                s.missileDamage *
                  (1 - MathUtils.smoothstep(d, 8, s.blastRadius)),
                r.owner,
                game,
                'missile',
              )
          }
        } else if (victim && !ground)
          damage(victim, s.gunDamage, r.owner, game, 'gun')
      }
    }
  }
}
const identity = new Quaternion()
