import { MathUtils, Scene, WebGLRenderer } from 'three'
import { loadAircraft } from './aircraft.js'
import { ChaseCamera } from './chase-camera.js'
import { alpine } from './maps/alpine/index.js'

const params = new URLSearchParams(location.search)
const quality = { low: params.get('quality') === 'low' }
const canvas = document.querySelector('canvas')
const renderer = new WebGLRenderer({ canvas, antialias: !quality.low })
if (renderer.capabilities.maxTextureSize < 8192) quality.low = true
renderer.shadowMap.enabled = !quality.low
const scene = new Scene()
const chase = new ChaseCamera()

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
  chase.update(aircraft)

  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    const ratio = Math.min(
      devicePixelRatio,
      quality.low ? 1 : 1.5,
      Math.sqrt((quality.low ? 950000 : 3000000) / (width * height)),
    )
    renderer.setDrawingBufferSize(width, height, ratio)
    chase.resize(width / height)
    map.update(chase.camera)
    renderer.render(scene, chase.camera)
  }
  draw()
  new ResizeObserver(draw).observe(canvas)
  canvas.addEventListener('webglcontextrestored', draw)
  if (params.has('benchmark')) {
    const { benchmark } = await import('./benchmark.js')
    benchmark(renderer, scene, chase.camera)
  }
}

start().catch((error) => {
  console.error(error)
  canvas.replaceWith(
    'Unable to load SKYSTRIKE. Check the map and aircraft files and reload.',
  )
})
