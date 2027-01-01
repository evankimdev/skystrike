import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Generate one atlas for the recessed screens, dial faces and keypad caps.
function instruments() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')
  g.fillStyle = '#081416'
  g.fillRect(0, 0, 1024, 1024)
  g.lineWidth = 3
  g.textAlign = 'center'
  g.font = 'bold 21px monospace'
  for (let i = 0; i < 2; i++) {
    g.save()
    g.translate(256 + i * 512, 256)
    g.strokeStyle = '#4ac998'
    g.fillStyle = '#94ffc4'
    g.fillText(
      i ? 'SYS    ENG    FUEL    TEST' : 'NAV   ▲   AUTO    HSD',
      0,
      -220,
    )
    g.fillText('DCLT    FCR    HSD    SWAP', 0, 231)
    if (!i) {
      for (let r of [62, 124, 186]) {
        g.beginPath()
        g.arc(0, 10, r, 0, Math.PI * 2)
        g.stroke()
      }
      for (let j = 0; j < 36; j++) {
        g.rotate(Math.PI / 18)
        g.fillRect(-1, 181, 3, j % 3 ? 7 : 14)
      }
      g.strokeStyle = '#71dafa'
      g.stroke(new Path2D('M-80 -182 L0 26 L93 -180 M-22 5 H22 M0 -14 V30'))
    } else {
      for (let j = 0; j < 6; j++) {
        const y = -150 + j * 57
        g.fillText(['RPM', 'TEMP', 'OIL', 'HYD', 'PWR', 'FLOW'][j], -134, y)
        g.strokeRect(-62, y - 16, 220, 16)
        g.fillRect(-60, y - 14, 100 + 60 * Math.sin(j * 4), 12)
      }
    }
    g.restore()
  }
  for (let i = 0; i < 4; i++) {
    g.save()
    g.translate(128 + i * 256, 640)
    g.fillStyle = '#101317'
    g.fillRect(-128, -128, 256, 256)
    g.fillStyle = '#e8e7d4'
    g.font = '18px Arial'
    for (let j = 0; j < 50; j++) {
      g.fillRect(-1, -115, 3, j % 5 ? 10 : 18)
      if (j % 5 === 0) g.fillText(j / 5, 0, -77)
      g.rotate(Math.PI / 25)
    }
    g.rotate(i * 1.7 - 1)
    g.fill(new Path2D('M0 -98 L6 15 H-6Z'))
    g.restore()
  }
  g.fillStyle = '#363d42'
  g.fillRect(0, 768, 1024, 256)
  g.fillStyle = '#ececdd'
  g.font = 'bold 46px monospace'
  'COM1 COM2 IFF LIST A-A A-G 1 2 3 RCL 4 5 6 ENTR 7 8 9 0 SEQ DCS'
    .split(' ')
    .forEach((v, i) =>
      g.fillText(
        v,
        102.4 * ((i % 10) + 0.5),
        852 + 128 * Math.floor(i / 10),
        94,
      ),
    )
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map })
}

export function cockpitScene(jet) {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight(0xffeed5, 2.35)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -1.6,
    right: 1.6,
    top: 1.6,
    bottom: -1.6,
    near: 0.1,
    far: 8,
  })
  sun.shadow.normalBias = 0.002
  sun.target.position.z = -4
  scene.add(sun, sun.target, new T.HemisphereLight(0xe6f2ff, 0xa4a198, 1.55))
  const shell = jet.getObjectByName('Tinted_canopy')
  const canopy = new T.Mesh(
    shell.geometry,
    new T.MeshPhongMaterial({
      color: 0xbdb499,
      transparent: true,
      opacity: 0.055,
      side: T.BackSide,
      depthWrite: false,
      specular: 0xaaaaaa,
      shininess: 95,
    }),
  )
  scene.add(canopy)
  const solids = [],
    faces = []
  const black = 0x14171a,
    metal = 0x39414a,
    rim = 0x59636a,
    silver = 0xb0b4ae
  function add(geo, x, y, z, color, rx = 0, rz = 0) {
    if (geo.index) geo = geo.toNonIndexed()
    geo.rotateX(rx)
    geo.rotateZ(rz)
    geo.translate(x, y, z)
    const c = new T.Color(color),
      arr = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < arr.length; i += 3) c.toArray(arr, i)
    geo.setAttribute('color', new T.BufferAttribute(arr, 3))
    solids.push(geo)
  }
  function box(x, y, z, w, h, d, c, r = 0, rx = 0, rz = 0) {
    add(
      r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
      x,
      y,
      z,
      c,
      rx,
      rz,
    )
  }
  function disc(x, y, z, r, d, c, rx = Math.PI / 2) {
    add(new T.CylinderGeometry(r, r, d, 16), x, y, z, c, rx)
  }
  function face(x, y, z, w, h, u, v, du, dv) {
    const geo = new T.PlaneGeometry(w, h),
      uv = geo.attributes.uv
    for (let i = 0; i < 4; i++)
      uv.setXY(
        i,
        (u + uv.getX(i) * du) / 1024,
        1 - (v + (1 - uv.getY(i)) * dv) / 1024,
      )
    faces.push(geo.translate(x, y, z))
  }
  // Tub, seal rails and aft bow, traced from the source canopy cross sections.
  box(0, -0.09, -4, 0.87, 0.12, 2.5, black)
  box(0, 0.23, -4.91, 0.86, 0.65, 0.19, metal)
  box(0, 0.29, -3.08, 0.87, 0.69, 0.6, metal, 0.04)
  for (const s of [-1, 1]) {
    box(s * 0.411, 0.17, -4, 0.065, 0.56, 1.94, metal, 0.018, -0.08)
    box(s * 0.394, 0.441, -4, 0.067, 0.047, 1.86, black, 0.015, -0.08)
    box(s * 0.396, 0.465, -4, 0.024, 0.012, 1.85, rim, 0.005, -0.08)
    for (let j = 0; j < 20; j++)
      disc(
        s * 0.395,
        0.395 + j * 0.007,
        -4.84 + j * 0.09,
        0.004,
        0.008,
        silver,
        0,
      )
    // Canted shoulders of the glare shield
    box(s * 0.257, 0.554, -4.71, 0.32, 0.07, 0.34, black, 0.022, 0, -s * 0.34)
    box(s * 0.256, 0.527, -4.57, 0.32, 0.014, 0.045, metal, 0.005, 0, -s * 0.34)
    for (let j = 0; j < 13; j++) {
      const offset = (j - 6) * 0.013
      box(
        s * (0.257 + offset),
        0.592 - offset * 0.354,
        -4.684,
        0.007,
        0.003,
        0.093,
        metal,
        0,
        0,
        -s * 0.34,
      )
    }
    for (const k of [-1, 1])
      disc(
        s * (0.257 + 0.115 * k),
        0.554 - 0.041 * k,
        -4.539,
        0.005,
        0.004,
        rim,
      )
    // Multifunction displays, bezels and option keys
    const x = s * 0.216
    box(x, 0.396, -4.612, 0.215, 0.21, 0.093, metal, 0.014)
    box(x, 0.396, -4.558, 0.199, 0.195, 0.028, black, 0.009)
    face(x, 0.396, -4.543, 0.146, 0.146, s < 0 ? 0 : 512, 0, 512, 512)
    for (let j = -2; j <= 2; j++)
      for (const k of [-1, 1]) {
        box(
          x + j * 0.029,
          0.396 + k * 0.085,
          -4.54,
          0.016,
          0.011,
          0.012,
          rim,
          0.002,
        )
        box(
          x + k * 0.086,
          0.396 + j * 0.029,
          -4.54,
          0.011,
          0.016,
          0.012,
          rim,
          0.002,
        )
      }
    for (const k of [-1, 1])
      disc(x + k * 0.085, 0.31, -4.54, 0.009, 0.021, metal)
    // Seat rails, shoulder straps and side console banks
    box(s * 0.155, 0.47, -3.626, 0.04, 0.89, 0.08, black, 0.008, 0.15)
    box(s * 0.093, 0.458, -3.813, 0.05, 0.57, 0.024, 0x787966, 0.009, 0.16)
    box(s * 0.301, 0.115, -4.09, 0.184, 0.35, 1.03, metal, 0.016)
    for (let j = 0; j < 6; j++) {
      const z = -4.48 + j * 0.154
      box(s * 0.304, 0.298, z, 0.16, 0.019, 0.144, black, 0.004)
      for (let k = -1; k <= 1; k++) {
        const a = s * 0.304 + k * 0.045
        disc(a, 0.319, z - 0.032, 0.014, 0.025, rim, 0)
        box(a, 0.332, z - 0.032, 0.003, 0.002, 0.019, silver)
        disc(a, 0.313, z + 0.028, 0.009, 0.013, metal, 0)
        disc(
          a,
          0.328,
          z + 0.028,
          0.003,
          0.026,
          j === 3 ? 0xbc4a2a : silver,
          0.2,
        )
      }
    }
  }
  for (const [z, w, h, y] of [
    [-3.29, 0.417, 0.588, 0.474],
    [-2.74, 0.367, 0.444, 0.535],
  ]) {
    const path = []
    for (let i = 0; i <= 48; i++) {
      const t = (i * Math.PI) / 48
      path.push(new T.Vector3(w * Math.cos(t), y + h * Math.sin(t), z))
    }
    add(
      new T.TubeGeometry(new T.CatmullRomCurve3(path), 48, 0.019, 8),
      0,
      0,
      0,
      black,
    )
    add(
      new T.TubeGeometry(new T.CatmullRomCurve3(path), 48, 0.009, 8),
      0,
      0,
      -0.015,
      rim,
    )
  }
  // Ejection seat, cushion, padded head box and adjustment hardware
  box(0, 0.13, -3.995, 0.385, 0.14, 0.52, 0x424637, 0.04)
  box(0, 0.495, -3.702, 0.334, 0.699, 0.152, black, 0.028, 0.16)
  box(0, 0.481, -3.759, 0.283, 0.595, 0.113, 0x454939, 0.034, 0.16)
  box(0, 0.864, -3.638, 0.262, 0.214, 0.186, metal, 0.023)
  box(0, 0.864, -3.735, 0.236, 0.172, 0.062, 0x252526, 0.027)
  for (let i = 0; i < 6; i++)
    box(0, 0.813 + i * 0.02, -3.767, 0.203, 0.002, 0.001, 0x383735)
  for (const s of [-1, 1]) {
    disc(s * 0.129, 0.864, -3.691, 0.012, 0.15, 0x9a8c60, 0)
    box(s * 0.129, 0.799, -3.705, 0.035, 0.033, 0.058, black, 0.006)
  }
  // Throttle and right-hand sidestick
  box(-0.295, 0.38, -4.207, 0.137, 0.082, 0.111, black, 0.026)
  disc(0.29, 0.393, -4.24, 0.026, 0.191, black, -0.22)
  box(0.29, 0.486, -4.261, 0.07, 0.085, 0.086, black, 0.016)
  disc(0.28, 0.504, -4.215, 0.011, 0.012, 0xb63021)
  // Central stack and round standby instruments
  box(0, 0.43, -4.596, 0.217, 0.39, 0.111, metal, 0.014)
  box(0, 0.571, -4.528, 0.196, 0.128, 0.034, black, 0.008)
  for (let i = 0; i < 20; i++) {
    const x = ((i % 5) - 2) * 0.036,
      y = 0.614 - Math.floor(i / 5) * 0.028
    box(x, y, -4.509, 0.032, 0.024, 0.018, metal, 0.004)
    face(
      x,
      y,
      -4.499,
      0.029,
      0.02,
      (i % 10) * 102.4,
      768 + 128 * Math.floor(i / 10),
      102.4,
      128,
    )
  }
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? 0.052 : -0.052,
      y = i < 2 ? 0.446 : 0.344
    disc(x, y, -4.528, 0.05, 0.032, black)
    face(x, y, -4.511, 0.086, 0.086, 256 * i, 512, 256, 256)
    disc(x, y, -4.508, 0.005, 0.012, rim)
  }
  box(0, 0.658, -4.728, 0.248, 0.069, 0.377, black, 0.021)
  box(0, 0.691, -4.694, 0.177, 0.03, 0.156, metal, 0.01)
  disc(0, 0.703, -4.686, 0.06, 0.014, 0x324a49, 0)
  for (const s of [-1, 1]) {
    box(
      s * 0.109,
      0.764,
      -4.692,
      0.013,
      0.177,
      0.037,
      black,
      0.005,
      -0.16,
      s * 0.085,
    )
    box(s * 0.111, 0.725, -4.676, 0.024, 0.082, 0.052, metal, 0.004)
    disc(s * 0.11, 0.748, -4.645, 0.006, 0.015, silver)
  }
  const glass = new T.Mesh(
    new T.BoxGeometry(0.209, 0.252, 0.005),
    new T.MeshPhongMaterial({
      color: 0x69cbb4,
      transparent: true,
      opacity: 0.085,
      depthWrite: false,
    }),
  )
  glass.position.set(0, 0.839, -4.704)
  glass.rotation.x = -0.16
  glass.renderOrder = 2
  const edge = new T.LineSegments(
    new T.EdgesGeometry(glass.geometry),
    new T.LineBasicMaterial({
      color: 0x96d8cf,
      transparent: true,
      opacity: 0.5,
    }),
  )
  glass.add(edge)
  const body = new T.Mesh(
    mergeGeometries(solids),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.21,
    }),
  )
  body.castShadow = body.receiveShadow = true
  scene.add(body, glass, new T.Mesh(mergeGeometries(faces), instruments()))
  return {
    scene,
    sun,
    lightDirection: new T.Vector3(-16, 12, 3).setLength(3),
    inverse: new T.Quaternion(),
  }
}
