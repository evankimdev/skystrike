import {
  Box3,
  DataTexture,
  DynamicDrawUsage,
  Frustum,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RedIntegerFormat,
  ShortType,
  Vector3,
} from 'three'
import { terrainMaterial, pineMaterial } from './materials.js'
import { forest } from './forest.js'

export const graphics = {
  chunkSize: 1024, // multiples of 128 metres
  renderDistance: 30000,
  lodEnds: [1200, 4300, 10000, 20500], // end of each transition in metres
  textureSize: 512,
  anisotropy: 4,
  vegetationDensity: 1,
  forestRange: 6600,
  lookAheadSeconds: 4,
  uploadsPerFrame: 2,
}

export function settings(low) {
  return low
    ? {
        ...graphics,
        lodEnds: [0, 2200, 6500, 15000],
        textureSize: 256,
        anisotropy: 2,
        vegetationDensity: 0.42,
        forestRange: 4300,
        uploadsPerFrame: 1,
      }
    : graphics
}

export function detailLevel(distance, ends) {
  let level = 0
  while (level < ends.length && distance >= ends[level]) level++
  return level
}

// Each batch shares a single indexed grid. Chunks send just their origin.
// All resolutions stay available, even on an abrupt change of direction.
function batch(scene, material, size, step, capacity) {
  const grid = new PlaneGeometry(size, size, size / step, size / step)
  grid.translate(size / 2, size / 2, 0)
  const geo = new InstancedBufferGeometry()
  geo.setIndex(grid.index)
  geo.setAttribute('position', grid.attributes.position)
  const origins = new InstancedBufferAttribute(
    new Float32Array(2 * capacity),
    2,
  )
  origins.setUsage(DynamicDrawUsage)
  geo.setAttribute('origin', origins)
  const mesh = new Mesh(geo, material)
  mesh.frustumCulled = false
  scene.add(mesh)
  return { geo, origins, count: 0 }
}

export function stream(scene, land, data, sample, config) {
  const { chunkSize: size, renderDistance: range, lodEnds } = config
  if (size % 128 || size < 512 || range < size)
    throw Error('Invalid terrain dimensions')
  const heights = new DataTexture(data, 1537, 2049, RedIntegerFormat, ShortType)
  heights.internalFormat = 'R16I'
  heights.needsUpdate = true
  const material = terrainMaterial(land, heights, config)
  const radius = Math.ceil((range + config.lookAheadSeconds * 425) / size) + 1
  const batches = Array.from({ length: 5 }, (_, i) =>
    batch(scene, material, size, 8 << i, (radius * 2 + 1) ** 2),
  )
  const trees = forest(
    scene,
    land,
    sample,
    config,
    pineMaterial(config.forestRange),
  )
  const active = new Map()
  const bounds = new Box3()
  const frustum = new Frustum(),
    matrix = new Matrix4()
  const ahead = new Vector3(),
    last = new Vector3(Infinity, 0, 0)
  let epoch = 0

  return (camera, aircraft, speed, velocity) => {
    const eye = camera.position
    const altitude = Math.max(0, eye.y - 2600)
    material.uniforms.altitude.value = altitude
    if (velocity) ahead.copy(velocity)
    else ahead.set(0, 0, -speed).applyQuaternion(aircraft.quaternion)
    ahead.multiplyScalar(config.lookAheadSeconds).add(aircraft.position)
    // Stream a complete ring independent of the view. Only the visible
    // subset is submitted. Renew the ring before entering the next chunk.
    if (eye.distanceToSquared(last) > 64 * 64) {
      epoch++
      last.copy(eye)
      const cx = Math.floor(eye.x / size),
        cd = Math.floor(-eye.z / size)
      for (let i = cx - radius; i <= cx + radius; i++)
        for (let j = cd - radius; j <= cd + radius; j++) {
          const x = i * size,
            d = j * size
          const dx = Math.max(0, Math.abs(eye.x - x - size / 2) - size / 2)
          const dz = Math.max(0, Math.abs(-eye.z - d - size / 2) - size / 2)
          const distance = Math.sqrt(dx * dx + dz * dz + altitude * altitude)
          if (
            dx * dx + dz * dz > range * range &&
            Math.hypot(x + size / 2 - ahead.x, d + size / 2 + ahead.z) > range
          )
            continue
          const key = i + ',' + j
          let tile = active.get(key)
          if (!tile) {
            tile = { x, d, key }
            active.set(key, tile)
          }
          tile.epoch = epoch
          tile.distance = distance
          // Keep fine grids until every boundary vertex has collapsed.
          tile.level = detailLevel(distance - 128, lodEnds)
        }
      for (const [key, tile] of active)
        if (tile.epoch !== epoch) active.delete(key)
    }
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    )
    trees.begin()
    for (const tile of active.values()) {
      const { x, d, level, distance } = tile
      if (distance > range + size) continue
      bounds.min.set(x, -50, -d - size)
      bounds.max.set(x + size, 5600, -d)
      const visible = frustum.intersectsBox(bounds)
      if (visible) {
        const b = batches[level]
        b.origins.setXY(b.count++, x, d)
      }
      if (
        distance <
        config.forestRange + speed * config.lookAheadSeconds + size
      )
        trees.request(tile, ahead, visible)
    }
    for (const b of batches) {
      b.geo.instanceCount = b.count
      if (b.count) {
        b.origins.clearUpdateRanges()
        b.origins.addUpdateRange(0, b.count * 2)
        b.origins.needsUpdate = true
      }
      b.count = 0
    }
    trees.finish()
  }
}
