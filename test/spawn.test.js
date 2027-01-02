import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { Combat } from '../src/combat/game.js'
import { damage, nose } from '../src/combat/rules.js'
import { begin, receive, snapshot } from '../src/match/round.js'

function setup(offline, local = 0, height = () => -20) {
  const game = new Combat(new Object3D(), height)
  begin(game, game.actors, [0, 1, 2, 3], local, offline)
  return game
}

for (const offline of [true, false]) {
  const mode = offline ? 'practice' : 'private room'
  test(
    mode +
      ' joins an active group far from the map origin and ignores a lone pilot',
    () => {
      const g = setup(offline)
      const [a, b, c, d] = g.actors
      a.jet.position.set(-40000, 1100, 10000)
      b.jet.position.set(91000, 1200, 60000)
      c.jet.position.copy(b.jet.position).add(new Vector3(500, 10, 100))
      d.dead = 1 / 120
      g.tick(1 / 120, {})
      assert.ok(d.jet.position.distanceTo(b.jet.position) < 3500)
      for (const other of [b, c]) {
        const delta = d.jet.position.clone().sub(other.jet.position)
        assert.ok(delta.length() >= g.settings.spawnSeparation)
        assert.ok(
          delta
            .normalize()
            .dot(nose.clone().applyQuaternion(other.jet.quaternion)) <= 0.9,
        )
      }
      if (!offline) {
        const client = setup(false, 3)
        receive(client, JSON.parse(JSON.stringify(snapshot(g, 245, []))))
        assert.ok(client.player.jet.position.equals(d.jet.position))
        assert.ok(client.player.jet.quaternion.equals(d.jet.quaternion))
      }
    },
  )
  test(
    mode + ' handles simultaneous deaths over water and respects separation',
    () => {
      const g = setup(offline)
      for (const a of g.actors) {
        a.dead = 1 / 120
        a.jet.position.set(21000, 0, -12300)
      }
      g.tick(1 / 120, {})
      for (const a of g.actors) {
        assert.equal(a.dead, 0)
        assert.ok(a.jet.position.y >= 300)
        for (const b of g.actors)
          if (a !== b) {
            const d = a.jet.position.distanceTo(b.jet.position)
            assert.ok(d >= 1100 && d < 8000)
          }
      }
    },
  )
  test(
    mode + ' checks the terrain ahead at initial placement and respawn',
    () => {
      const height = (x, d) => (Math.abs(d % 300) < 90 ? 2830 : 40)
      const g = setup(offline, 0, height)
      const check = (a) => {
        const axis = nose.clone().applyQuaternion(a.jet.quaternion)
        for (let i = 0; i <= 1792; i += 32) {
          const pos = a.jet.position.clone().addScaledVector(axis, i)
          assert.ok(pos.y >= height(pos.x, -pos.z) + 300)
        }
      }
      for (const a of g.actors) check(a)
      for (const a of g.actors) {
        a.jet.position.y = 25
        a.generation++
        g.place(a)
        check(a)
      }
    },
  )
}
test('a live round on the preferred approach causes a new selection', () => {
  const g = setup(false)
  const a = g.player
  a.generation++
  g.place(a)
  const first = a.jet.position.clone()
  const r = g.shots.pool[0]
  r.life = 1
  r.pos.copy(first)
  r.dir.copy(nose)
  r.speed = 1150
  g.place(a)
  assert.ok(a.jet.position.distanceTo(first) > 150)
})

import { Vector2 } from 'three'
import { radarPoint } from '../src/combat/radar.js'
test('both radars place 4 km at half scale and include 8 km regardless of altitude', () => {
  const g = setup(false)
  const point = new Vector2(),
    origin = new Vector3(350, 950, 0)
  for (const radius of [95, 202]) {
    const visible = (z) =>
      radarPoint(
        point,
        origin,
        new Vector3(350, 4200, z),
        g.settings.radarRange,
        radius,
      )
    assert.ok(visible(-4000))
    assert.equal(point.y, -radius / 2)
    assert.ok(visible(8000))
    assert.equal(point.y, radius)
    assert.ok(!visible(8001))
  }
})

function checkFormation(game) {
  for (const a of game.actors) {
    assert.equal(a.dead, 0)
    const forward = nose.clone().applyQuaternion(a.jet.quaternion)
    for (const b of game.actors) {
      if (a === b) continue
      const delta = b.jet.position.clone().sub(a.jet.position)
      assert.ok(Math.abs(delta.y) >= 150)
      delta.y = 0
      const d = delta.length()
      assert.ok(d >= 1100 && d < 8000)
      const other = nose.clone().applyQuaternion(b.jet.quaternion)
      assert.ok(forward.dot(delta) / d <= 0.7 || other.dot(delta) / d >= -0.7)
      const speed = (x) => (x.id && !x.human ? game.settings.botSpeed : 235)
      const v = other
        .multiplyScalar(speed(b))
        .addScaledVector(forward, -speed(a))
      const t = Math.min(
        6,
        Math.max(0, -delta.dot(v) / Math.max(1, v.lengthSq())),
      )
      assert.ok(delta.addScaledVector(v, t).length() >= 450)
    }
  }
}

test('shared round seeds reserve identical approaches for different local pilots', () => {
  const host = setup(false),
    guest = setup(false, 3)
  const positions = new Set()
  for (let i = 0; i < 40; i++) {
    for (const [game, local] of [
      [host, 0],
      [guest, 3],
    ])
      begin(game, game.actors, [0, 1, 2, 3], local, false, i * 0.151)
    checkFormation(host)
    positions.add(host.player.jet.position.x)
    for (const a of host.actors) {
      const b = guest.actors.find((x) => x.slot === a.slot)
      assert.ok(a.jet.position.equals(b.jet.position))
      assert.ok(a.jet.quaternion.equals(b.jet.quaternion))
    }
  }
  assert.equal(positions.size, 40)
})

test('opening and simultaneous respawn paths stay clear with six bots and no input', () => {
  const game = new Combat(
    new Object3D(),
    () => 0,
    () => {},
    { bots: 6 },
  )
  for (let i = 0; i < 40; i++) {
    begin(game, game.actors, [0, 1, 2, 3, 4, 5, 6], 0, true, i * 0.151)
    checkFormation(game)
    for (const a of game.actors) {
      a.dead = 1 / 120
      a.jet.position.set(0, 0, 0)
    }
    game.tick(1 / 120, {})
    checkFormation(game)
    if (i < 5)
      for (let n = 0; n < 720; n++) {
        game.tick(1 / 120, {})
        for (const a of game.actors)
          for (const b of game.actors)
            if (a !== b)
              assert.ok(a.jet.position.distanceTo(b.jet.position) >= 450)
      }
  }
})

for (const [mode, offline, id] of [
  ['pilot', true, 0],
  ['bot', true, 1],
  ['host', false, 0],
  ['guest', false, 1],
]) {
  test(
    mode + ' gets fresh approaches through repeated five-second deaths',
    () => {
      const game = setup(offline)
      begin(game, game.actors, [0, 1], 0, offline)
      const a = game.actors[id],
        other = game.actors[1 - id]
      const client = offline ? null : setup(false, 1)
      const history = [a.jet.position.clone()]
      let min = Infinity
      for (let life = 1; life <= 20; life++) {
        const heading = nose.clone().applyQuaternion(a.jet.quaternion)
        damage(a, 100, other, game)
        assert.equal(a.dead, 5)
        // Hold the fight still for ten lives, then move it far from the origin.
        for (let frame = 0; frame < 600; frame++) {
          other.jet.position.set(life <= 10 ? 0 : 30000, 900, 0)
          other.jet.rotation.set(0, 0, 0)
          other.age = 0
          game.tick(1 / 120, {})
          if (frame < 599) assert.ok(a.dead > 0)
        }
        assert.equal(a.dead, 0)
        assert.equal(a.generation, life)
        const pos = a.jet.position
        assert.ok(pos.distanceTo(other.jet.position) < 8000)
        assert.ok(Math.abs(pos.y - history.at(-1).y) >= 80)
        assert.ok(
          heading.angleTo(nose.clone().applyQuaternion(a.jet.quaternion)) >=
            (25 * Math.PI) / 180,
        )
        for (const old of history.slice(-10)) {
          min = Math.min(min, Math.hypot(pos.x - old.x, pos.z - old.z))
          assert.ok(min >= 900)
        }
        history.push(pos.clone())
        assert.ok(a.spawnHistory.length <= 10)
        if (client) {
          receive(
            client,
            JSON.parse(JSON.stringify(snapshot(game, 300 - life * 5, []))),
          )
          const remote = client.actors.find((b) => b.slot === a.slot)
          assert.ok(remote.jet.position.equals(pos))
          assert.ok(remote.jet.quaternion.equals(a.jet.quaternion))
        }
      }
    },
  )
}
