import {
  TextureLoader,
  HemisphereLight,
  DirectionalLight,
  RepeatWrapping,
  Vector3,
} from 'three'
import { terrainSampler, clearanceProfile } from './route.js'
import { stream, settings } from './streaming.js'
import heightUrl from './height.bin?url'
import landUrl from './land.webp'
import lowLandUrl from './land-low.webp'
import lowCloudUrl from './sky-low.webp'
import cloudUrl from './sky.webp'
import { river, sky } from './materials.js'

async function elevation() {
  const response = await fetch(heightUrl)
  if (!response.ok) throw new Error('Missing elevation grid')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const data = new Int16Array(await new Response(stream).arrayBuffer())
  for (let i = 0; i < data.length; i++) {
    if (i % 1537) data[i] += data[i - 1]
  }
  return data
}

export async function alpine(scene, quality) {
  const loader = new TextureLoader()
  const [data, land, clouds] = await Promise.all([
    elevation(),
    loader.loadAsync(quality.low ? lowLandUrl : landUrl),
    loader.loadAsync(quality.low ? lowCloudUrl : cloudUrl),
  ])
  land.flipY = clouds.flipY = false
  const config = settings(quality.low)
  const size = config.chunkSize
  land.anisotropy = config.anisotropy
  clouds.wrapS = RepeatWrapping
  const dome = sky(clouds)
  const sun = new DirectionalLight(0xfff2df, 3.75)
  const spawn = new Vector3(510, 745, 0)
  sun.target.position.copy(spawn)
  sun.position.copy(spawn).add(new Vector3(-16, 12, 3))
  sun.castShadow = !quality.low
  Object.assign(sun.shadow.camera, {
    left: -10,
    right: 10,
    bottom: -10,
    top: 10,
    near: 5,
    far: 36,
  })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.018
  sun.shadow.bias = -0.00018
  sun.shadow.autoUpdate = true
  sun.shadow.needsUpdate = true
  scene.add(sun.target)
  const water = river(clouds)
  scene.add(dome, water, sun, new HemisphereLight(0xddeaff, 0x9b947e, 1.35))
  // The terminal range is part of the same fixed heightfield as the valley.
  const sample = terrainSampler(
    (x, d) => data[((d + 4096) / 16) * 1537 + (x + 12288) / 16] * 0.5,
  )
  const updateStream = stream(scene, land, data, sample, config)
  const offset = sun.position.clone().sub(spawn)
  function update(camera, aircraft, speed = 235, dt = 0) {
    water.material.uniforms.seconds.value += dt
    sun.target.position.copy(aircraft.position)
    sun.position.copy(aircraft.position).add(offset)
    dome.position.copy(camera.position)
    // The water shader uses absolute world coordinates. Only move its
    // coverage at tile boundaries, far beyond the visible riverbanks.
    water.position.set(
      Math.round(camera.position.x / size) * size,
      0,
      Math.round(camera.position.z / size) * size,
    )
    updateStream(camera, aircraft, speed)
  }
  return {
    update,
    spawn,
    pitch: 12.4,
    floorAt: clearanceProfile(sample),
  }
}
