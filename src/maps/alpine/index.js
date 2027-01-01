import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  TextureLoader,
  HemisphereLight,
  DirectionalLight,
  RepeatWrapping,
  Frustum,
  Matrix4,
  Quaternion,
  Box3,
  Vector3,
} from 'three'
import { terrainSampler, clearanceProfile } from './route.js'
import { forest } from './forest.js'
import heightUrl from './height.bin?url'
import landUrl from './land.webp'
import lowLandUrl from './land-low.webp'
import lowCloudUrl from './sky-low.webp'
import cloudUrl from './sky.webp'
import { terrainMaterial, river, sky } from './materials.js'

async function elevation() {
  const response = await fetch(heightUrl)
  if (!response.ok) throw new Error('Missing elevation grid')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const data = new Int16Array(await new Response(stream).arrayBuffer())
  for (let i = 0; i < data.length; i++) {
    if (i % 1537) data[i] += data[i - 1]
  }
  return (x, d) => data[((d + 4096) / 16) * 1537 + (x + 12288) / 16] * 0.5
}

const size = 2048
function buildTile(x, d, step, sample, lod) {
  const n = size / step
  const vertices = new Float32Array((n + 1) ** 2 * 3)
  const indices = new Uint16Array(n * n * 6)
  const edges = [
    lod(x - size, d),
    lod(x + size, d),
    lod(x, d - size),
    lod(x, d + size),
  ]
  let k = 0
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const a = j * (n + 1) + i
      const X = x + i * step,
        D = d + j * step
      let z = sample(X, D)
      // Match the piecewise-linear edge of any coarser neighbor.
      const side = i === 0 ? edges[0] : i === n ? edges[1] : step
      const end = j === 0 ? edges[2] : j === n ? edges[3] : step
      if (side > step && D % side) {
        const s = Math.floor(D / side) * side,
          t = (D - s) / side
        z = sample(X, s) * (1 - t) + sample(X, s + side) * t
      }
      if (end > step && X % end) {
        const s = Math.floor(X / end) * end,
          t = (X - s) / end
        z = sample(s, D) * (1 - t) + sample(s + end, D) * t
      }
      vertices[3 * a] = X
      vertices[3 * a + 1] = z
      vertices[3 * a + 2] = -D
      if (i < n && j < n) {
        const b = a + n + 1
        indices[k++] = a
        indices[k++] = a + 1
        indices[k++] = b
        indices[k++] = b
        indices[k++] = a + 1
        indices[k++] = b + 1
      }
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(vertices, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return geometry
}

export async function alpine(scene, quality) {
  const loader = new TextureLoader()
  const [height, land, clouds] = await Promise.all([
    elevation(),
    loader.loadAsync(quality.low ? lowLandUrl : landUrl),
    loader.loadAsync(quality.low ? lowCloudUrl : cloudUrl),
  ])
  land.flipY = clouds.flipY = false
  land.anisotropy = quality.low ? 1 : 4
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
  const water = river()
  scene.add(dome, water, sun, new HemisphereLight(0xddeaff, 0x9b947e, 1.35))
  // The terminal range is part of the same fixed heightfield as the valley.
  const sample = terrainSampler(height)
  const material = terrainMaterial(land)
  const plant = forest(land, quality.low)
  const tiles = new Map()
  const frustum = new Frustum()
  const bounds = new Box3()
  const lastPosition = new Vector3(Infinity, 0, 0)
  let lastAspect = 0
  const lastRotation = new Quaternion()
  const offset = sun.position.clone().sub(spawn)
  function update(camera, aircraft) {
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
    const depth = -camera.position.z
    if (
      camera.position.distanceToSquared(lastPosition) < 64 * 64 &&
      camera.aspect === lastAspect &&
      Math.abs(camera.quaternion.dot(lastRotation)) > 0.99999
    )
      return
    lastRotation.copy(camera.quaternion)
    lastPosition.copy(camera.position)
    lastAspect = camera.aspect
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    )
    const lod = (x, d) => {
      const dist = Math.hypot(
        x + 1024 - camera.position.x,
        d + 1024 + camera.position.z,
      )
      return (dist < 7600 ? 16 : dist < 15400 ? 32 : 64) * (quality.low ? 2 : 1)
    }
    const first = Math.floor(depth / size) * size - 30720
    const west = Math.floor(camera.position.x / size) * size - 30720
    for (const [key, tile] of tiles) {
      if (
        tile.userData.depth < first ||
        tile.userData.depth >= first + 63488 ||
        tile.userData.x < west ||
        tile.userData.x >= west + 63488
      ) {
        tile.traverse((node) => node.geometry.dispose())
        scene.remove(tile)
        tiles.delete(key)
      }
    }
    for (let x = west; x < west + 63488; x += size)
      for (let d = first; d < first + 63488; d += size) {
        const key = x + ',' + d
        const previous = tiles.get(key)
        const distance = Math.hypot(
          x + 1024 - camera.position.x,
          d + 1024 - depth,
        )
        bounds.min.set(x, -40, -d - size)
        bounds.max.set(x + size, 5600, -d)
        // Keep recently seen tiles cached during loops, and prepare the
        // edge of the next view before the camera actually reaches it.
        bounds.expandByScalar(128 + distance * 0.012)
        const visible = distance < 30000 && frustum.intersectsBox(bounds)
        if (previous) previous.visible = visible
        if (!visible) continue
        const step = lod(x, d)
        const nearby = distance < (quality.low ? 5900 : 9200)
        const id = [
          nearby,
          step,
          lod(x - size, d),
          lod(x + size, d),
          lod(x, d - size),
          lod(x, d + size),
        ].join()
        if (previous && previous.name !== id) {
          previous.traverse((node) => node.geometry.dispose())
          scene.remove(previous)
          tiles.delete(key)
        }
        if (tiles.has(key)) continue
        const tile = new Mesh(buildTile(x, d, step, sample, lod), material)
        if (nearby) {
          const trees = plant(x, d, tile.geometry, step)
          if (trees) tile.add(trees)
        }
        tile.userData.x = x
        tile.userData.depth = d
        tile.name = id
        tiles.set(key, tile)
        scene.add(tile)
      }
  }
  return {
    update,
    spawn,
    pitch: 12.4,
    floorAt: clearanceProfile(sample),
  }
}
