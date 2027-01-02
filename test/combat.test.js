import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { rules, damage, fighter, impact } from '../src/combat/rules.js'
import { Rounds, acquire } from '../src/combat/weapons.js'
function setup() {
  const a = fighter(new Object3D(), 0),
    b = fighter(new Object3D(), 1)
  b.jet.position.z = -450
  b.previous.copy(b.jet.position)
  return {
    a,
    b,
    game: {
      actors: [a, b],
      height: () => -100,
      settings: rules,
      event: () => {},
    },
    shots: new Rounds(),
  }
}
test('swept hit boxes include wing and fin but exclude empty corners', () => {
  const { a } = setup()
  const hit = (x, y) => impact(new Vector3(x, y, 20), new Vector3(x, y, -20), a)
  assert.ok(hit(4, 0.15) < 1 && hit(0, 2) < 1)
  assert.equal(hit(4, 2), Infinity)
  a.jet.rotateZ(Math.PI / 2)
  assert.ok(hit(-0.15, 4) < 1)
})
test('gun uses aircraft direction and respects cooldown and pool bounds', () => {
  const { a, b, game, shots } = setup()
  assert.ok(shots.fire(a, false, game))
  assert.equal(a.ammo, 479)
  assert.ok(!shots.fire(a, false, game))
  for (let i = 0; i < 60; i++) shots.step(1 / 120, game)
  assert.equal(b.hp, 88)
  a.ammo = 0
  a.gun = 0
  assert.ok(!shots.fire(a, false, game))
})
test('lock needs line of sight, launch consumes one rail, direct kill scores once', () => {
  const { a, b, game, shots } = setup()
  acquire(a, { ...game, height: () => 10 }, 1)
  assert.equal(a.target, null)
  acquire(a, game, 0.1)
  assert.ok(!shots.fire(a, true, game))
  acquire(a, game, 0.7)
  assert.ok(shots.fire(a, true, game))
  assert.equal(a.missiles, 3)
  for (let i = 0; i < 300; i++) shots.step(1 / 120, game)
  assert.equal(b.hp, 0)
  assert.equal(b.dead, 5)
  damage(b, 100, a, game)
  assert.equal(b.deaths, 1)
  assert.equal(a.kills, 1)
})

import { Combat, terrainHit } from '../src/combat/game.js'
import { pilot } from '../src/combat/ai.js'
test('banked wing contact and full five second reset', () => {
  const jet = new Object3D()
  jet.position.y = 4
  jet.rotateZ(Math.PI / 2)
  assert.ok(terrainHit(jet, () => 0))
  const game = new Combat(
    jet,
    () => 0,
    () => {},
    { bots: 0 },
  )
  game.step(1 / 120, { fire: true })
  assert.equal(game.player.dead, 5)
  game.player.missiles = 0
  for (let i = 0; i < 599; i++) game.tick(1 / 120, {})
  assert.ok(game.player.dead > 0)
  game.tick(1 / 120, {})
  const p = game.player
  assert.deepEqual(
    [p.dead, p.deaths, p.hp, p.ammo, p.missiles],
    [0, 1, 100, 480, 4],
  )
})
test('bot breaks pursuit and evades an incoming missile', () => {
  const game = new Combat(new Object3D(), () => -1000)
  const bot = game.actors[2]
  bot.age = 8
  bot.prey = game.player
  bot.commit = 0
  pilot(bot, game, 0.01)
  assert.ok(bot.breakTime > 0)
  Object.assign(game.shots.pool[0], {
    life: 2,
    target: bot,
    pos: bot.jet.position.clone(),
  })
  pilot(bot, game, 0.01)
  assert.ok(bot.evade > 0)
})
test('offline dogfight produces fire and eliminations and stays bounded', () => {
  const tally = {}
  const g = new Combat(
    new Object3D(),
    () => -3000,
    (k) => (tally[k] = (tally[k] || 0) + 1),
  )
  g.settings.flareChance = 1
  for (let i = 0; i < 36000; i++) g.tick(1 / 120, {})
  console.log(
    tally,
    g.actors.map((a) => [a.kills, a.deaths]),
  )
  assert.ok(tally.gun && tally.launch && tally.destroy && tally.respawn)
  assert.equal(g.shots.pool.length, 256)
})

import { collide } from '../src/combat/game.js'
test('crossing airframes destroy each other once, near misses survive', () => {
  const { a, b, game } = setup()
  b.previous.set(0, 7, -10)
  b.jet.position.set(0, 7, 10)
  collide(game)
  assert.equal(a.hp + b.hp, 200)
  b.previous.y = b.jet.position.y = 0
  collide(game)
  collide(game)
  assert.deepEqual([a.deaths, b.deaths, a.kills, b.kills], [1, 1, 1, 1])
})

test('a persistent seeker costs a bot one burst, and a new missile can trigger another', () => {
  const g = new Combat(
    new Object3D(),
    () => 0,
    () => {},
    { flareChance: 0 },
  )
  const a = g.actors[1]
  a.age = 8
  for (let i = 0; i < 7; i++) {
    const threat = g.shots.pool[i]
    Object.assign(threat, { life: 2, target: a })
    threat.pos.copy(a.jet.position)
    for (let j = 0; j < 12; j++) pilot(a, g, 1 / 120)
    assert.equal(a.flares, Math.max(0, 5 - i))
  }
  damage(a, 100, null, g)
  for (let i = 0; i < 600; i++) g.tick(1 / 120, {})
  assert.equal(a.flares, 6)
})

test('five bots stay at varied heights and keep fighting without a continuous climb', () => {
  const g = new Combat(
    new Object3D(),
    () => 0,
    () => {},
    { flareChance: 1 },
  )
  assert.equal(g.actors.length, 6)
  const bots = g.actors.slice(1)
  const totals = bots.map(() => 0)
  let samples = 0
  for (let i = 0; i < 300 * 120; i++) {
    g.tick(1 / 120, {})
    if (i < 1200 || i % 120) continue
    samples++
    bots.forEach((a, j) => {
      totals[j] += a.jet.position.y
      assert.ok(a.jet.position.y < 3500)
    })
  }
  const avg = totals.map((y) => y / samples)
  assert.ok(Math.max(...avg) - Math.min(...avg) > 250)
  assert.ok(bots.some((a) => a.kills > 0))
})

test('a low bot pulls up ahead of rising terrain', () => {
  const height = (x, d) => Math.max(0, Math.min(650, (d - 300) * 0.75))
  const g = new Combat(new Object3D(), height)
  const bot = g.actors[1]
  bot.jet.position.set(0, 300, 0)
  bot.jet.rotation.set(0, 0, 0)
  for (let i = 0; i < 720; i++) {
    pilot(bot, g, 1 / 120)
    assert.ok(bot.jet.position.y > height(0, -bot.jet.position.z) + 80)
  }
  assert.ok(bot.jet.position.z < -950)
})
