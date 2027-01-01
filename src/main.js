import { mountHud } from './hud.js'
import { MathUtils, Scene, WebGLRenderer } from 'three'
import { loadAircraft } from './aircraft.js'
import { Views } from './views.js'
import { attachExhaust } from './exhaust.js'
import { Flight, flightInput, fly } from './flight.js'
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
  const [aircraft, map] = await Promise.all([
    loadAircraft(),
    alpine(scene, quality),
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
  const flight = new Flight()
  const updateHud = mountHud()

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
    fly(aircraft, flight, dt, controls, map.floorAt)
    exhaust(dt, flight.boosting)
    updateHud(aircraft, flight, chase.cockpit)
    if (chase.cockpit) chase.interior.update(aircraft, flight, dt)
    chase.update(aircraft, dt)
    map.update(chase.camera, aircraft, flight.speed, dt, flight.velocity)
    chase.render(renderer, scene)
    measure?.(time)
  })
}

start().catch((error) => {
  console.error(error)
  canvas.replaceWith(
    'Unable to load SKYSTRIKE. Check the map and aircraft files and reload.',
  )
})
