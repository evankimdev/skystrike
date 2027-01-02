import { session } from './match/session.js'
import { mountHud } from './hud.js'
import { MathUtils, Scene, WebGLRenderer } from 'three'
import { rules } from './combat/rules.js'
import { Combat } from './combat/game.js'
import { effects } from './combat/effects.js'
import { combatInput } from './combat/audio.js'
import { loadAircraft, loadMissile } from './aircraft.js'
import { Views } from './views.js'
import { attachExhaust } from './exhaust.js'
import { flightInput } from './flight.js'
import { alpine } from './maps/alpine/index.js'

const params = new URLSearchParams(location.search)
const quality = { low: params.get('quality') === 'low' }
const canvas = document.querySelector('canvas')
const renderer = new WebGLRenderer({ canvas, antialias: !quality.low })
if (renderer.capabilities.maxTextureSize < 8192) quality.low = true
// Count both world and interior passes in benchmark mode.
renderer.info.autoReset = false
renderer.shadowMap.enabled = !quality.low
const scene = new Scene()
const controls = flightInput()

async function start() {
  const [aircraft, map, missile] = await Promise.all([
    loadAircraft(),
    alpine(scene, quality),
    loadMissile(),
  ])
  aircraft.position.copy(map.spawn)
  aircraft.rotation.x = MathUtils.degToRad(map.pitch)
  aircraft.traverse((part) => {
    if (part.isMesh) part.castShadow = part.receiveShadow = !quality.low
  })
  scene.add(aircraft)
  const chase = new Views(aircraft, canvas, map.skyTextures)
  renderer.compile(chase.interior.scene, chase.eye)
  const exhaust = attachExhaust(aircraft)
  const sound = combatInput(canvas)
  const bots = Number(params.get('bots') ?? rules.bots)
  const game = new Combat(aircraft, map.height, undefined, {
    bots: 6,
  })
  const draw = effects(scene, aircraft, chase.interior, missile, game, sound)
  const updateHud = mountHud(game)
  const match = session(
    game,
    sound,
    Number.isInteger(bots) ? MathUtils.clamp(bots, 0, 6) : rules.bots,
    chase,
  )
  for (const a of game.actors.slice(1)) a.inactive = true

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    const ratio = Math.min(
      devicePixelRatio,
      quality.low ? 1 : 1.5,
      Math.sqrt((quality.low ? 950000 : 3000000) / (width * height)),
    )
    renderer.setDrawingBufferSize(width, height, ratio)
    chase.resize(width / height)
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  let previous
  let measure
  if (params.has('benchmark')) {
    const { benchmark } = await import('./benchmark.js')
    measure = benchmark(renderer)
  }
  document.addEventListener('visibilitychange', () => {
    previous = undefined
  })
  renderer.setAnimationLoop((time) => {
    if (document.hidden) return
    const dt =
      previous === undefined ? 0 : Math.max(0, (time - previous) / 1000)
    previous = time
    Object.assign(sound.input, controls)
    if (game.player.dead) {
      sound.input.launch = false
      sound.input.flare = 0
    }
    match.update(dt)
    const flight = game.flight
    flight.combat = game
    exhaust(dt, flight.boosting && !game.player.dead)
    chase.update(aircraft, dt, game.player.dead)
    const camera = chase.camera
    if (!chase.inside) {
      const floor = map.height(camera.position.x, -camera.position.z) + 4
      if (camera.position.y < floor) {
        camera.position.y = floor
        camera.lookAt(aircraft.position)
      }
    }
    camera.updateMatrixWorld()
    updateHud(aircraft, flight, chase.inside, camera)
    if (chase.inside) chase.interior.update(aircraft, flight, dt)
    draw(dt, camera)
    map.update(chase.camera, aircraft, flight.speed, dt, flight.velocity)
    chase.render(renderer, scene, map.clouds, match.weatherTime)
    measure?.(time)
  })
}

start().catch((error) => {
  console.error(error)
  canvas.replaceWith(
    'Unable to load SKYSTRIKE. Check the map and aircraft files and reload.',
  )
})
