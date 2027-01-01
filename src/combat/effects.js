import * as T from 'three'
import { mounts, muzzle, nose } from './rules.js'
const transform = new T.Object3D()
function batch(parent, geo, material, capacity) {
  const mesh = new T.InstancedMesh(geo, material, capacity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  parent.add(mesh)
  return mesh
}
function push(mesh, pos, q, x, y = x, z = x) {
  if (mesh.count >= mesh.instanceMatrix.count) return
  transform.position.copy(pos)
  transform.quaternion.copy(q)
  transform.scale.set(x, y, z)
  transform.updateMatrix()
  mesh.setMatrixAt(mesh.count++, transform.matrix)
  mesh.instanceMatrix.needsUpdate = true
}
function rack(parent, missile) {
  const rails = batch(
    parent,
    new T.BoxGeometry(0.083, 0.29, 1.37),
    new T.MeshStandardMaterial({ color: 0x69717c }),
    4,
  )
  const stores = batch(parent, missile.geometry, missile.material, 4)
  const identity = new T.Quaternion()
  for (const pos of [...mounts].reverse()) {
    push(stores, pos, identity, 1)
    push(rails, pos.clone().add(new T.Vector3(0, 0.22, 0)), identity, 1)
  }
  return stores
}
function particles(parent, limit, smoke) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')
  const glow = g.createRadialGradient(32, 32, 1, 32, 32, 32)
  glow.addColorStop(0, '#fff')
  glow.addColorStop(0.32, '#ffffffab')
  glow.addColorStop(1, '#ffffff00')
  g.fillStyle = glow
  g.fillRect(0, 0, 64, 64)
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
    blending: smoke ? T.NormalBlending : T.AdditiveBlending,
  })
  const mesh = batch(parent, new T.PlaneGeometry(), material, limit)
  // Per-instance alpha independent of smoke colour.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float fade; varying float opacityScale;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nopacityScale=fade;',
      )
    shader.fragmentShader =
      'varying float opacityScale;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.a*=opacityScale;',
      )
  }
  const fade = new T.InstancedBufferAttribute(new Float32Array(limit), 1)
  mesh.geometry.setAttribute('fade', fade)
  mesh.renderOrder = smoke ? 3 : 4
  const color = new T.Color()
  return {
    mesh,
    draw(pos, q, size, hex, alpha) {
      const i = mesh.count
      if (i >= limit) return
      push(mesh, pos, q, size)
      mesh.setColorAt(i, color.set(hex))
      mesh.instanceColor.needsUpdate = true
      fade.setX(i, alpha)
      fade.needsUpdate = true
    },
  }
}

export function effects(scene, jet, interior, missile, game, sound) {
  const racks = [rack(jet, missile), rack(interior.scene, missile)]
  const bots = game.actors.slice(1).map((a) => {
    const group = new T.Group()
    // Share GLB buffers. Distant contacts need only the principal airframe.
    for (const name of [
      'Airframe',
      'Tinted_canopy',
      'Rudder',
      'Flaperon_L',
      'Flaperon_R',
      'Stabilator_L',
      'Stabilator_R',
    ]) {
      const part = jet.getObjectByName(name).clone()
      part.castShadow = part.receiveShadow = false
      group.add(part)
    }
    const stores = rack(group, missile)
    a.jet.add(group)
    scene.add(a.jet)
    return { a, group, stores }
  })
  const missiles = batch(
    scene,
    missile.geometry,
    missile.material,
    game.actors.length * 4,
  )
  const tracer = batch(
    scene,
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ color: 0xffdf86 }),
    game.shots.pool.length,
  )
  const flame = particles(scene, 240, false),
    cloud = particles(scene, 480, true)
  const sparks = Array.from({ length: 440 }, () => ({
    pos: new T.Vector3(),
    velocity: new T.Vector3(),
    life: 0,
  }))
  let cursor = 0
  function emit(pos, duration, size, c, hot, speed) {
    const p = sparks[cursor++ % sparks.length]
    p.pos.copy(pos)
    p.life = p.duration = duration
    p.size = size
    p.color = c
    p.hot = hot
    p.velocity.randomDirection().multiplyScalar(speed * Math.random())
    if (!hot) p.velocity.y += 4
  }
  game.event = (kind, pos, a) => {
    if (kind === 'respawn') return
    if (kind === 'trail' || kind === 'smoke') {
      emit(
        pos,
        kind === 'trail' ? 1.3 : 2,
        kind === 'trail' ? 6 : 12,
        kind === 'trail' ? 0xdde1e2 : 0x29282b,
        false,
        3,
      )
      return
    }
    sound.play(kind, jet.position.distanceTo(pos))
    if (kind === 'launch') emit(pos, 0.18, 4, 0xffba53, true, 0)
    if (kind === 'hit') emit(pos, 0.13, 7, 0xffb02d, true, 0)
    if (kind === 'blast' || kind === 'destroy') {
      for (let i = 0; i < 16; i++) {
        emit(
          pos,
          0.28 + Math.random() * 0.53,
          17,
          i % 2 ? 0xff6810 : 0xffca52,
          true,
          53,
        )
        emit(pos, 1.4 + Math.random(), 29, 0x383639, false, 27)
      }
    }
  }
  const rotation = new T.Quaternion(),
    temp = new T.Vector3()
  return (dt, camera) => {
    const q = camera.quaternion
    for (const mesh of racks) mesh.count = game.player.missiles
    for (const { a, group, stores } of bots) {
      const d = a.jet.position.distanceTo(jet.position)
      a.jet.visible = !a.dead && d < 5500
      if (!a.jet.visible) continue
      for (let i = 1; i < group.children.length; i++)
        group.children[i].visible = d < 650
      stores.count = a.missiles
    }
    tracer.count = missiles.count = flame.mesh.count = cloud.mesh.count = 0
    for (const a of game.actors)
      if (a.flash > 0 && !a.dead) {
        temp.copy(muzzle).applyQuaternion(a.jet.quaternion).add(a.jet.position)
        flame.draw(temp, q, 1.95, 0xffbc4e, 0.95)
      }
    for (const r of game.shots.pool) {
      if (r.life <= 0) continue
      rotation.setFromUnitVectors(nose, r.dir)
      if (r.missile) {
        push(missiles, r.pos, rotation, 1)
        temp.copy(r.pos).addScaledVector(r.dir, -1.6)
        flame.draw(temp, q, 2.6, 0xff9e3e, 0.94)
      } else {
        const width = Math.min(
          0.54,
          0.054 + r.pos.distanceTo(camera.position) * 0.00042,
        )
        push(tracer, r.pos, rotation, width, width, 13)
        flame.draw(r.pos, q, width * 7, 0xff9e36, 0.9)
      }
    }
    for (const p of sparks) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) continue
      p.pos.addScaledVector(p.velocity, dt)
      const f = p.life / p.duration
      ;(p.hot ? flame : cloud).draw(
        p.pos,
        q,
        p.size * (1.45 - f),
        p.color,
        f * (p.hot ? 0.48 : 0.63),
      )
    }
  }
}
