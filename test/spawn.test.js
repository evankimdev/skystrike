import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { Combat } from '../src/combat/game.js'
import { nose } from '../src/combat/rules.js'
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
        for (let i = 0; i <= 800; i += 32) {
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
