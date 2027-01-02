import { Box3, Quaternion, Ray, Vector3 } from 'three'

export const rules = {
  bots: 5,
  botClearances: [300, 750, 1500, 480, 1050, 1250],
  health: 100,
  ammo: 480,
  missiles: 4,
  respawn: 5,
  gunRate: 20,
  gunSpeed: 1150,
  gunLife: 1.6,
  gunDamage: 12,
  lockRange: 2800,
  lockCone: 18,
  lockTime: 0.65,
  launchDelay: 0.85,
  missileSpeed: 426,
  missileTurn: 0.72,
  seekerCone: 38,
  flareCharges: 6,
  flareChance: 0.68,
  missileLife: 10,
  blastRadius: 24,
  missileDamage: 110,
  botSpeed: 198,
  pursuitSpeed: 296,
  botTurn: 0.76,
  botRange: 1050,
  botBurst: 0.28,
  botPause: 2.2,
  spawnClearance: 300,
  spawnSeparation: 1100,
  spawnVertical: 150,
  spawnLookahead: 6,
  spawnPass: 450,
  spawnHistory: 10,
  spawnReuseDistance: 900,
  radarRange: 8000,
}
export const mounts = [
  [-3.82, -0.27, 1],
  [3.82, -0.27, 1],
  [-2.54, -0.29, 0.46],
  [2.54, -0.29, 0.46],
].map((v) => new Vector3(...v))
const barrels = [new Vector3(-0.74, 0.03, -2.8), new Vector3(0.74, 0.03, -2.8)]
// Ammo is already synchronized. A flash belongs to the round just consumed.
export function muzzle(actor, fired = false) {
  return barrels[(actor.ammo + Number(fired)) & 1]
}
export const nose = new Vector3(0, 0, -1)
const boxes = []
function box(x, y, z, w, h, d) {
  boxes.push(
    new Box3().setFromCenterAndSize(new Vector3(x, y, z), new Vector3(w, h, d)),
  )
}
// Local bounds measured from the F-16, stepped to follow wing sweep.
box(0, -0.05, -6, 0.89, 0.86, 4.94)
box(0, 0.12, -3.86, 1.35, 1.85, 2.9)
box(0, -0.16, 0.55, 1.88, 1.78, 7.5)
box(0, -0.13, 5.05, 1.45, 1.45, 2.34)
box(0, 1.67, 4.94, 0.23, 2.85, 2.16)
for (const s of [-1, 1]) {
  box(s * 1.67, 0.11, 0.48, 1.55, 0.34, 4.03)
  box(s * 3, 0.13, 1.01, 1.24, 0.28, 3.22)
  box(s * 4.28, 0.15, 1.62, 1.42, 0.24, 2.33)
  box(s * 1.93, -0.21, 5.22, 2.26, 0.38, 2.13)
}
const inv = new Quaternion(),
  ray = new Ray(),
  point = new Vector3(),
  end = new Vector3()
// Sweep relative to the moving target to prevent fast rounds tunnelling.
export function impact(start, finish, actor) {
  inv.copy(actor.jet.quaternion).invert()
  ray.origin.subVectors(start, actor.previous).applyQuaternion(inv)
  end.subVectors(finish, actor.jet.position).applyQuaternion(inv)
  ray.direction.subVectors(end, ray.origin)
  const length = ray.direction.length()
  if (ray.origin.lengthSq() > (length + 10) ** 2) return Infinity
  ray.direction.normalize()
  let first = Infinity
  for (const shape of boxes) {
    if (shape.containsPoint(ray.origin)) return 0
    if (ray.intersectBox(shape, point))
      first = Math.min(first, point.distanceTo(ray.origin))
  }
  return first <= length ? first / length : Infinity
}

export function fighter(jet, id, settings = rules) {
  return {
    jet,
    id,
    previous: jet.position.clone(),
    velocity: new Vector3(),
    kills: 0,
    deaths: 0,
    generation: 0,
    spawnHistory: [],
    ...fresh(settings),
  }
}
export function fresh(s) {
  return {
    hp: s.health,
    ammo: s.ammo,
    missiles: s.missiles,
    dead: 0,
    gun: 0,
    launch: 0,
    flash: 0,
    flares: s.flareCharges,
    target: null,
    lock: 0,
    burst: 0,
    evade: 0,
    breakTime: 0,
    commit: 0,
    age: 0,
  }
}
export function damage(actor, amount, owner, game, weapon = 'collision') {
  if (actor.dead) return
  actor.hp = Math.max(0, actor.hp - amount)
  if (!actor.hp) {
    actor.dead = game.settings.respawn
    actor.deaths++
    actor.flash = 0
    if (owner && owner !== actor) owner.kills++
    if (game.feed) {
      game.feed.unshift({
        killer: owner?.name ?? 'Terrain',
        victim: actor.name,
        weapon,
        life: 5,
      })
      game.feed.length = Math.min(4, game.feed.length)
    }
    game.event('destroy', actor.jet.position, actor)
  } else game.event('hit', actor.jet.position, actor)
}
