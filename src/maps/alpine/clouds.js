import * as T from 'three'
import daylight from './daylight.glsl?raw'
import fragment from './clouds.glsl?raw'
import { cellSize, formations, noiseVolume, wind } from './weather.js'

export function atmosphere(scene, low, sun) {
  const range = low ? 20000 : 26000
  const size = 64
  const field = new T.Data3DTexture(noiseVolume(size), size, size, size)
  field.format = T.RedFormat
  field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping
  field.magFilter = T.LinearFilter
  field.minFilter = T.LinearMipmapLinearFilter
  field.generateMipmaps = true
  field.needsUpdate = true
  const layer = new T.Scene()
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
  })
  const clip = new T.Vector2()
  const radius = Math.ceil(range / cellSize) + 1
  const clouds = new T.InstancedMesh(
    new T.BoxGeometry(2, 2, 2),
    new T.ShaderMaterial({
      uniforms: {
        field: { value: field },
        range: { value: range },
        quality: { value: low ? 0.62 : 1 },
        clipPlanes: { value: clip },
      },
      transparent: true,
      premultipliedAlpha: true,
      side: T.BackSide,
      depthFunc: T.AlwaysDepth,
      depthWrite: true,
      vertexShader: `
    varying vec3 surface;
    flat varying vec3 center;
    flat varying vec3 radii;
    void main(){
      center=instanceMatrix[3].xyz;
      radii=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
      surface=center+position*radii;
      gl_Position=projectionMatrix*viewMatrix*vec4(surface,1.);
    }`,
      fragmentShader: daylight + fragment,
    }),
    2 * (radius * 2 + 1) ** 2,
  )
  clouds.frustumCulled = false
  clouds.instanceMatrix.setUsage(T.DynamicDrawUsage)
  layer.add(clouds)
  // Render at reduced resolution and blend once against the world's depth.
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        image: { value: target.texture },
        depthMap: { value: target.depthTexture },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      vertexShader: `varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `uniform sampler2D image,depthMap;varying vec2 tex;
   void main(){
     vec4 col=texture2D(image,tex);
     if(col.a<.001)discard;
     gl_FragDepth=texture2D(depthMap,tex).r;
     gl_FragColor=col;
   }`,
    }),
  )
  quad.renderOrder = -10
  quad.frustumCulled = false
  scene.add(quad)
  const drift = new T.Vector3(),
    frustum = new T.Frustum(),
    bounds = new T.Box3(),
    matrix = new T.Matrix4()
  const bufferSize = new T.Vector2(),
    clear = new T.Color()
  let lastX, lastZ
  const banks = [],
    visible = []
  return (renderer, camera, time) => {
    drift.copy(wind).multiplyScalar(time)
    const x = Math.floor((camera.position.x - drift.x) / cellSize)
    const z = Math.floor((camera.position.z - drift.z) / cellSize)
    if (x !== lastX || z !== lastZ) {
      lastX = x
      lastZ = z
      banks.length = 0
      for (let i = x - radius; i <= x + radius; i++)
        for (let j = z - radius; j <= z + radius; j++)
          for (const bank of formations(i, j))
            banks.push({ ...bank, pos: new T.Vector3() })
    }
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    )
    visible.length = 0
    let shade = 0
    for (const bank of banks) {
      bank.pos.copy(bank.center).add(drift)
      bank.distance = bank.pos.distanceToSquared(camera.position)
      if (bank.distance >= range * range) continue
      // A broad penumbra follows the moving volume, including inside it.
      const delta = bank.pos.y - sun.target.position.y
      if (delta > -bank.radii.y) {
        const along = Math.max(0, delta) / 12
        const x =
          (bank.pos.x - sun.target.position.x + 16 * along) / bank.radii.x
        const z =
          (bank.pos.z - sun.target.position.z - 3 * along) / bank.radii.z
        const y = Math.min(0, delta) / bank.radii.y
        shade = Math.max(
          shade,
          1 - T.MathUtils.smoothstep(x * x + y * y + z * z, 0.06, 0.86),
        )
      }
      bounds.min.copy(bank.pos).sub(bank.radii)
      bounds.max.copy(bank.pos).add(bank.radii)
      if (frustum.intersectsBox(bounds)) visible.push(bank)
    }
    sun.intensity =
      (4.15 + 0.48 * T.MathUtils.clamp(sun.target.position.y / 9000, 0, 1)) *
      (1 - 0.7 * shade)
    visible.sort((a, b) => b.distance - a.distance)
    clouds.count = 0
    for (const { radii, pos } of visible) {
      matrix.makeScale(radii.x, radii.y, radii.z).setPosition(pos)
      clouds.setMatrixAt(clouds.count++, matrix)
    }
    quad.visible = clouds.count > 0
    if (!quad.visible) return sun.intensity
    clouds.instanceMatrix.needsUpdate = true
    clip.set(camera.near, camera.far)
    renderer.getDrawingBufferSize(bufferSize)
    const scale = Math.min(
      low ? 0.36 : 0.55,
      Math.sqrt((low ? 135000 : 490000) / (bufferSize.x * bufferSize.y)),
    )
    target.setSize(
      Math.max(1, Math.round(bufferSize.x * scale)),
      Math.max(1, Math.round(bufferSize.y * scale)),
    )
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(clear)
    renderer.setRenderTarget(target)
    renderer.setClearColor(0, 0)
    renderer.render(layer, camera)
    renderer.setRenderTarget(null)
    renderer.setClearColor(clear, alpha)
    return sun.intensity
  }
}
