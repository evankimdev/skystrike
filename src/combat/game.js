import { Object3D, Vector3 } from 'three'
import { Flight, fly } from '../flight.js'
import { rules, fighter, fresh, damage, impact } from './rules.js'
import { Rounds, acquire } from './weapons.js'
import { pilot } from './ai.js'

const open = () => -Infinity
const probe = new Vector3()
const tips = [
  [0, -1.28, -1],
  [0, 0, -8.45],
  [0, -0.72, 6],
  [0, 3, 5],
  [-4.95, 0.1, 1.7],
  [4.95, 0.1, 1.7],
]
export function terrainHit(jet, height) {
  for (const xyz of tips) {
    probe.fromArray(xyz).applyQuaternion(jet.quaternion).add(jet.position)
    if (probe.y <= height(probe.x, -probe.z)) return true
  }
  return false
}

// Sweep the centre and extremities through the other moving airframe.
const from = new Vector3()
function crosses(a, b) {
  if (impact(a.previous, a.jet.position, b) < Infinity) return true
  for (const xyz of tips) {
    probe.fromArray(xyz).applyQuaternion(a.jet.quaternion)
    from.copy(probe).add(a.previous)
    if (impact(from, probe.add(a.jet.position), b) < Infinity) return true
  }
  return false
}
export function collide(game) {
  for (const a of game.actors)
    for (const b of game.actors) {
      if (
        a.id >= b.id ||
        a.dead ||
        b.dead ||
        a.jet.position.distanceToSquared(b.jet.position) > 28 ** 2
      )
        continue
      if (crosses(a, b) || crosses(b, a)) {
        damage(a, game.settings.health, b, game)
        damage(b, game.settings.health, a, game)
      }
    }
}

export class Combat {
  constructor(jet, height, event = () => {}, settings = {}) {
    this.settings = { ...rules, ...settings }
    this.height = height
    this.event = event
    this.spawn = jet.position.clone()
    this.attitude = jet.quaternion.clone()
    this.player = fighter(jet, 0, this.settings)
    this.flight = new Flight()
    this.actors = [this.player]
    this.shots = new Rounds()
    this.feed = []
    this.remainder = 0
    for (let id = 1; id <= this.settings.bots; id++) {
      const a = fighter(new Object3D(), id, this.settings)
      this.actors.push(a)
      this.place(a)
    }
  }
  deploy(a, random = Math.random) {
    if (a.dead || a.flare > 1e-8) return false
    a.flare = this.settings.flareCooldown
    for (const r of this.shots.pool) {
      if (
        r.life <= 0 ||
        r.target !== a ||
        r.pos.distanceToSquared(a.jet.position) > 900 ** 2
      )
        continue
      if (random() < this.settings.flareChance) {
        r.target = null
        r.dir.y -= 0.22
        r.dir.normalize()
      }
    }
    this.event('flare', a.jet.position, a)
    return true
  }
  incoming(a = this.player) {
    return !a.dead && this.shots.pool.some((r) => r.life > 0 && r.target === a)
  }
  place(a) {
    const p = this.player.jet
    if (a.human) {
      const angle = ([0, 2, 1, 3][a.slot] * Math.PI) / 2
      // Offset opposing lanes so pilots can pass without an inevitable collision.
      a.jet.position
        .set(14, 0, 620)
        .applyAxisAngle(vertical, angle)
        .add(this.spawn)
      const pos = a.jet.position
      pos.y = Math.max(pos.y, this.height(pos.x, -pos.z) + 300)
      a.jet.rotation.set(0, angle, 0)
      a.flight = new Flight()
      if (!a.id) this.flight = a.flight
    } else if (!a.id) {
      a.jet.position.copy(this.spawn)
      a.jet.quaternion.copy(this.attitude)
      this.flight = new Flight()
    } else {
      const first = a.id === 1
      const angle = (a.id - 2) * 2.4 + 0.9
      const pos = a.jet.position
      pos
        .set(
          first ? 0 : Math.sin(angle) * 1100,
          first ? 0 : 175,
          first ? -490 : -Math.cos(angle) * 1100,
        )
        .applyQuaternion(p.quaternion)
        .add(p.position)
      pos.y = Math.max(pos.y, this.height(pos.x, -pos.z) + 200)
      if (first) a.jet.quaternion.copy(p.quaternion)
      else
        a.jet.quaternion.setFromUnitVectors(
          forward,
          probe.subVectors(p.position, pos).normalize(),
        )
      a.nextLaunch = 8 + a.id
      a.prey = null
    }
    a.previous.copy(a.jet.position)
    a.velocity.setScalar(0)
  }
  step(dt, controls) {
    this.remainder += Math.min(dt, 0.25)
    const tick = 1 / 120
    while (this.remainder >= tick - 1e-10) {
      this.remainder -= tick
      this.tick(tick, controls)
    }
  }
  tick(dt, controls) {
    for (const entry of this.feed) entry.life -= dt
    while (this.feed.at(-1)?.life <= 0) this.feed.pop()
    for (const a of this.actors) {
      a.previous.copy(a.jet.position)
      a.flare = Math.max(0, a.flare - dt)
      if (a.dead) {
        if (a.input) a.input.launch = a.input.flare = false
        a.dead -= dt
        if (a.dead <= 1e-8) {
          Object.assign(a, fresh(this.settings), { flare: a.flare })
          a.generation++
          this.place(a)
          this.event('respawn', a.jet.position, a)
        }
        continue
      }
      a.age += dt
      for (const key of ['flash', 'gun', 'launch'])
        a[key] = Math.max(0, a[key] - dt)
      acquire(a, this, dt)
      if (a.id && !a.human) pilot(a, this, dt)
      else {
        const flight = a.human ? a.flight : this.flight
        const input = a.id ? a.input : controls
        fly(a.jet, flight, dt, input, open)
        a.velocity.copy(flight.velocity)
        if (input.flare) {
          this.deploy(a)
          input.flare = false
        }
        if (input.fire) this.shots.fire(a, false, this)
        if (input.launch) {
          this.shots.fire(a, true, this)
          input.launch = false
        }
      }
      if (terrainHit(a.jet, this.height))
        damage(a, this.settings.health, null, this, 'terrain')
      if (
        a.hp > 0 &&
        a.hp <= 60 &&
        Math.floor(a.age * 14) !== Math.floor((a.age - dt) * 14)
      )
        this.event('smoke', a.jet.position, a)
    }
    collide(this)
    this.shots.step(dt, this)
  }
}
const vertical = new Vector3(0, 1, 0)
const forward = new Vector3(0, 0, -1)
