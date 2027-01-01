import { AmbientLight, Color, DirectionalLight, Scene, WebGLRenderer } from 'three'
import { loadAircraft } from './aircraft.js'
import { ChaseCamera } from './chase-camera.js'

const canvas = document.querySelector('canvas')
const renderer = new WebGLRenderer({ canvas, antialias: true })
const scene = new Scene()
scene.background = new Color(0xbac3cb)

const sun = new DirectionalLight(0xfff4e3, 3.7)
sun.position.set(-7, 7, 4)
const bounce = new DirectionalLight(0xffefe0, 0.5)
bounce.position.set(6, -6, -3)
scene.add(bounce)
scene.add(new AmbientLight(0xe6efff, 1.35), sun)

const chase = new ChaseCamera()

async function start() {
  const aircraft = await loadAircraft()
  scene.add(aircraft)
  chase.update(aircraft)

  // Static preview. Render on demand to keep GPU usage idle between changes.
  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    renderer.setDrawingBufferSize(width, height, Math.min(window.devicePixelRatio, 2))
    chase.resize(width / height)
    renderer.render(scene, chase.camera)
  }

  new ResizeObserver(draw).observe(canvas)
  canvas.addEventListener('webglcontextrestored', draw)
}

start().catch(error => {
  console.error(error)
  canvas.replaceWith('Unable to load the F-16C. Check the model file and reload.')
})
