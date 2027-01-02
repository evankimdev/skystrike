import { Quaternion, Vector3 } from 'three'
import { fresh } from '../combat/rules.js'

export const duration = 300
export const nameOf = (slot) => 'Falcon ' + (slot + 1)
export function standings(game) {
  return [...game.actors].sort((a, b) => b.kills - a.kills || a.slot - b.slot)
}
export function begin(game, pool, slots, local, offline, phase = 0) {
  game.phase = phase
  game.feed = []
  game.remainder = 0
  game.resetEffects = true
  for (const r of game.shots.pool) {
    r.life = 0
    r.target = null
  }
  const order = [local, ...slots.filter((i) => i !== local)]
  game.actors = pool.slice(0, slots.length)
  for (const a of pool) {
    a.inactive = a.id >= slots.length
    if (a.inactive) continue
    Object.assign(a, fresh(game.settings), {
      slot: order[a.id],
      input: {},
      human: !offline,
      kills: 0,
      deaths: 0,
      generation: 0,
      spawnHistory: [],
      blend: null,
    })
    a.name = offline
      ? a.id
        ? [
            '',
            'Viper AI',
            'Ghost AI',
            'Lynx AI',
            'Echo AI',
            'Wolf AI',
            'Rook AI',
          ][a.id]
        : 'You'
      : nameOf(a.slot)
  }
  // Clients store the local pilot first. Reserve in authoritative slot order
  // so the initial frame agrees before the first network snapshot.
  const reserved = []
  for (const a of [...game.actors].sort((a, b) => a.slot - b.slot)) {
    if (game.place(a, reserved)) reserved.push(a)
    else a.dead = 0.25
  }
}
export function drop(game, slot) {
  const a = game.actors.find((x) => x.slot === slot)
  if (!a) return
  a.inactive = true
  a.dead = 1
  game.actors = game.actors.filter((x) => x !== a)
  for (const r of game.shots.pool) {
    if (r.owner === a) r.life = 0
    if (r.target === a) r.target = null
  }
}
export function applyInput(a, data) {
  if (!Array.isArray(data) || data.length !== 7) return
  const [pitch, yaw, roll, boost, fire, launch, flare] = data
  if (![pitch, yaw, roll].every((x) => Number.isFinite(x) && Math.abs(x) <= 1))
    return
  Object.assign(a.input, {
    pitch,
    yaw,
    roll,
    boost: boost === true,
    fire: fire === true,
  })
  if (!a.dead) {
    a.input.launch ||= launch === true
    // Retain separate key presses even when several packets arrive in one tick.
    if (Number.isInteger(flare) && flare > 0)
      a.input.flare = Math.min(a.flares, (a.input.flare || 0) + flare)
  }
}
const telemetry = [
  'speed',
  'verticalSpeed',
  'pitchVelocity',
  'rollVelocity',
  'fuel',
  'boosting',
  'stalled',
]
const fields = [
  'hp',
  'ammo',
  'missiles',
  'dead',
  'kills',
  'deaths',
  'flash',
  'flares',
  'lock',
  'launch',
  'generation',
]
export function snapshot(game, time, events) {
  const actors = game.actors.map((a) => [
    a.slot,
    a.jet.position.toArray(),
    a.jet.quaternion.toArray(),
    a.velocity.toArray(),
    a.target?.slot ?? -1,
    fields.map((k) => a[k]),
    telemetry.map((k) => a.flight[k]),
  ])
  const shots = []
  for (const r of game.shots.pool)
    if (r.life > 0)
      shots.push([
        r.pos.toArray(),
        r.dir.toArray(),
        r.speed,
        r.missile,
        r.target?.slot ?? -1,
      ])
  return { type: 'state', actors, shots, time, events, feed: game.feed }
}
// Only the host runs physics. Ease corrections to the latest pose and
// extrapolate by at most 100 ms between ordered snapshots.
export function receive(game, msg) {
  game.feed = msg.feed.slice(0, 4)
  const bySlot = (id) => game.actors.find((a) => a.slot === id)
  for (const [id, pos, q, velocity, target, values, flight] of msg.actors) {
    const a = bySlot(id)
    if (!a) continue
    const generation = a.generation
    fields.forEach((k, i) => (a[k] = values[i]))
    telemetry.forEach((k, i) => (a.flight[k] = flight[i]))
    a.target = bySlot(target)
    a.velocity.fromArray(velocity)
    a.flight.velocity.copy(a.velocity)
    if (!a.blend || generation !== a.generation || a.dead) {
      a.jet.position.fromArray(pos)
      a.jet.quaternion.fromArray(q)
      a.blend = { pos: new Vector3(), q: new Quaternion() }
    }
    a.blend.pos.fromArray(pos)
    a.blend.q.fromArray(q)
    a.blend.age = 0
  }
  for (const r of game.shots.pool) r.life = 0
  msg.shots
    .slice(0, game.shots.pool.length)
    .forEach(([pos, dir, speed, missile, target], i) => {
      const r = game.shots.pool[i]
      r.pos.fromArray(pos)
      r.dir.fromArray(dir)
      Object.assign(r, { life: 0.15, missile, speed, target: bySlot(target) })
    })
  for (const [kind, pos, id] of msg.events) {
    const a = bySlot(id)
    if (a) game.event(kind, new Vector3().fromArray(pos), a)
  }
}
export function smooth(game, dt) {
  const rate = 1 - Math.exp(-34 * dt)
  for (const a of game.actors) {
    const b = a.blend
    if (!b || a.dead) continue
    b.pos.addScaledVector(a.velocity, Math.max(0, Math.min(dt, 0.1 - b.age)))
    b.age += dt
    a.jet.position.lerp(b.pos, rate)
    a.jet.quaternion.slerp(b.q, rate)
  }
  for (const r of game.shots.pool)
    if (r.life > 0) {
      r.life -= dt
      r.pos.addScaledVector(r.dir, r.speed * dt)
    }
}
