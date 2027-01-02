import { damage, muzzle } from '../src/combat/rules.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { flightSettings, fly } from '../src/flight.js'
import { Combat } from '../src/combat/game.js'
import {
  begin,
  snapshot,
  receive,
  smooth,
  applyInput,
  drop,
  standings,
  duration,
} from '../src/match/round.js'
import { gunSight } from '../src/combat/aim.js'
import { ChaseCamera } from '../src/chase-camera.js'
function round(local = 0) {
  const g = new Combat(new Object3D(), () => -1000)
  begin(g, g.actors, [0, 1], local, false)
  // Weapon fixtures require a deliberately aligned pass, independent of
  // the safe randomized spawn planner tested in spawn.test.js.
  for (const a of g.actors) {
    a.jet.position.set(a.slot ? -14 : 14, 745, a.slot ? -620 : 620)
    a.jet.rotation.set(0, a.slot ? Math.PI : 0, 0)
    a.previous.copy(a.jet.position)
  }
  return g
}
test('host input, state mapping, incoming warning, death and rematch', () => {
  const g = round(),
    guest = round(1)
  assert.equal(duration, 300)
  const [a, b] = g.actors
  b.jet.position.x = a.jet.position.x // aligned gun pass
  applyInput(b, [0, 0, 0, false, false, false, false])
  for (let i = 0; i < 96; i++) g.tick(1 / 120, {})
  g.tick(1 / 120, { launch: true })
  receive(guest, JSON.parse(JSON.stringify(snapshot(g, 299, []))))
  assert.equal(guest.player.slot, 1)
  assert.ok(guest.incoming())
  assert.equal(guest.actors[1].missiles, 3)
  const old = guest.player.jet.position.clone()
  smooth(guest, 0.016)
  assert.ok(old.distanceTo(guest.player.jet.position) > 0)
  applyInput(b, [99, 0, 0, true, true, true, true])
  assert.equal(b.input.pitch, 0)
  for (let i = 0; i < 220; i++) g.tick(1 / 120, { fire: true })
  assert.equal(standings(g)[0], a)
  assert.ok(b.dead && a.kills === 1)
  receive(guest, snapshot(g, 297, []))
  assert.equal(guest.player.deaths, 1)
  for (let i = 0; i < 620; i++) g.tick(1 / 120, {})
  receive(guest, snapshot(g, 292, []))
  assert.equal(guest.player.hp, 100)
  begin(g, g.actors, [0, 1], 0, false)
  assert.equal(a.kills, 0)
  drop(g, 1)
  assert.equal(g.actors.length, 1)
})
test('six immediate bursts per life, no recharge, restores only on respawn', () => {
  const g = round()
  for (const a of g.actors) {
    a.jet.position.x = 5000 * a.id
    const r = g.shots.pool[0]
    Object.assign(r, { life: 1, target: a })
    r.pos.copy(a.jet.position)
    assert.equal(a.flares, 6)
    assert.ok(g.deploy(a, () => 0.99))
    assert.ok(g.incoming(a))
    assert.ok(g.deploy(a, () => 0))
    assert.ok(!g.incoming(a))
    r.life = 0
    for (let i = 0; i < 4; i++) assert.ok(g.deploy(a))
    assert.ok(!g.deploy(a))
  }
  for (let i = 0; i < 1440; i++) g.tick(1 / 120, {})
  for (const a of g.actors) {
    assert.equal(a.flares, 0)
    damage(a, 100, null, g)
    assert.ok(!g.deploy(a))
  }
  for (let i = 0; i < 600; i++) g.tick(1 / 120, {})
  for (const a of g.actors) assert.equal(a.flares, 6)
})

test('host queues quick guest presses and replicates counts and bursts by slot', () => {
  const g = round(),
    client = round(1)
  const events = [],
    remote = []
  g.event = (kind, pos, a) => events.push([kind, pos.toArray(), a.slot])
  client.event = (kind, pos, a) => remote.push([kind, a.slot])
  for (const n of [2, 1, 0])
    applyInput(g.actors[1], [0, 0, 0, false, false, false, n])
  const input = { flare: 1 }
  for (let i = 0; i < 5; i++) g.tick(1 / 120, input)
  receive(client, JSON.parse(JSON.stringify(snapshot(g, 299, events))))
  assert.equal(client.player.flares, 3)
  assert.equal(client.actors[1].flares, 5)
  assert.deepEqual(remote, [
    ['flare', 0],
    ['flare', 1],
    ['flare', 1],
    ['flare', 1],
  ])
})
test('missile loses lock outside the seeker cone', () => {
  const g = round(),
    [a, b] = g.actors
  a.target = b
  a.lock = 1
  g.shots.fire(a, true, g)
  b.jet.position.set(900, 745, 620)
  for (let i = 0; i < 30; i++) g.shots.step(1 / 120, g)
  assert.equal(g.shots.pool[0].target, null)
})
for (const bot of [false, true]) {
  for (const boost of [false, true]) {
    test(`${bot ? 'bot' : 'player'} missile overtakes a straight target at ${boost ? 'afterburner' : 'cruise'}`, () => {
      const g = round()
      const [target, shooter] = g.actors
      const dt = 1 / 120
      const speed =
        flightSettings.cruiseSpeed *
        (boost ? flightSettings.boostMultiplier : 1)
      target.flight.speed = speed
      target.jet.position.set(0, 1000, -450)
      shooter.jet.position.set(0, 1000, 0)
      shooter.jet.rotation.set(0, 0, 0)
      shooter.human = !bot
      shooter.velocity.set(0, 0, bot ? g.settings.botSpeed : speed).negate()
      shooter.target = target
      shooter.lock = 1
      assert.ok(g.shots.fire(shooter, true, g))
      const shot = g.shots.pool[0]
      const previous = new Vector3()
      let peak = 0
      for (let i = 0; shot.life > 0 && i < 1200; i++) {
        target.previous.copy(target.jet.position)
        fly(target.jet, target.flight, dt, { boost }, () => 0)
        target.velocity.copy(target.flight.velocity)
        assert.equal(target.flight.boosting, boost)
        assert.ok(g.incoming(target))
        previous.copy(shot.pos)
        g.shots.step(dt, g)
        peak = Math.max(peak, shot.pos.distanceTo(previous) / dt)
      }
      assert.ok(Math.abs(peak - 426) < 1e-6)
      assert.equal(target.hp, 0)
      assert.equal(shooter.kills, 1)
      assert.ok(!g.incoming(target))
    })
  }
}

test('reticle matches actual tracer projection during lag, rotation and orbit', () => {
  const g = round(),
    a = g.player
  drop(g, 1)
  const chase = new ChaseCamera(),
    cam = chase.camera,
    v = new Vector3()
  chase.resize(16 / 9)
  chase.update(a.jet)
  a.jet.rotation.set(0.035, 0.046, 0.15)
  chase.update(a.jet, 0.016)
  cam.rotateY(0.07)
  cam.updateMatrixWorld()
  assert.ok(gunSight(g, cam, v))
  g.shots.fire(a, false, g)
  const r = g.shots.pool[0]
  assert.ok(
    v.distanceTo(r.pos.clone().addScaledVector(r.dir, 800).project(cam)) < 1e-9,
  )
  cam.rotateY(Math.PI)
  cam.updateMatrixWorld()
  assert.ok(!gunSight(g, cam, v))
})

test('host feed preserves weapon, callsigns and expiry on each client', () => {
  for (const missile of [true, false]) {
    const g = round(),
      guest = round(1)
    const [a, b] = g.actors
    a.target = b
    a.lock = 1
    if (!missile) {
      b.hp = 12
      b.jet.position.x = a.jet.position.x
    }
    assert.ok(g.shots.fire(a, missile, g))
    for (let i = 0; i < 420 && !b.dead; i++) g.tick(1 / 120, {})
    assert.equal(g.feed.length, 1)
    receive(guest, JSON.parse(JSON.stringify(snapshot(g, 297, []))))
    assert.deepEqual(guest.feed, g.feed)
    assert.equal(guest.feed[0].killer, 'Falcon 1')
    assert.equal(guest.feed[0].victim, 'Falcon 2')
    assert.equal(guest.feed[0].weapon, missile ? 'missile' : 'gun')
    for (let i = 0; i < 602; i++) g.tick(1 / 120, {})
    receive(guest, snapshot(g, 292, []))
    assert.equal(guest.feed.length, 0)
  }
})

test('four pilots can pass through spawn lanes without automatic collisions', () => {
  const g = new Combat(new Object3D(), () => -1000)
  begin(g, g.actors, [0, 1, 2, 3], 0, false)
  for (let i = 0; i < 500; i++) g.tick(1 / 120, {})
  assert.ok(g.actors.every((a) => a.hp === 100))
})

test('both gun barrels match their flashes, sights and remote tracers through a bank', () => {
  const g = round(),
    client = round(1)
  const a = g.player
  a.jet.rotation.set(0.21, 0.65, 1.1)
  const chase = new ChaseCamera()
  chase.resize(16 / 9)
  chase.update(a.jet)
  chase.camera.updateMatrixWorld()
  const sight = new Vector3()
  for (let i = 0; i < 4; i++) {
    assert.ok(gunSight(g, chase.camera, sight))
    assert.ok(g.shots.fire(a, false, g))
    const shot = g.shots.pool[i]
    const local = a.jet.worldToLocal(shot.pos.clone())
    assert.ok(Math.abs(local.x - (i % 2 ? 0.74 : -0.74)) < 1e-8)
    assert.ok(
      sight.distanceTo(
        shot.pos.clone().addScaledVector(shot.dir, 800).project(chase.camera),
      ) < 1e-8,
    )
    receive(client, snapshot(g, 290, []))
    const remote = client.actors[1]
    assert.ok(remote.flash > 0)
    assert.ok(
      remote.jet
        .localToWorld(muzzle(remote, true).clone())
        .distanceTo(client.shots.pool[i].pos) < 1e-8,
    )
    a.gun = 0
  }
  assert.equal(a.ammo, 476)
})
