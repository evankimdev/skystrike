import * as T from 'three'
import { heading, feet, knots, stores } from './instruments.js'

function screen(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  const g = c.getContext('2d')
  g.scale(size / 1024, size / 1024)
  g.textAlign = 'center'
  return { g, map }
}
function circle(g, r) {
  g.beginPath()
  g.arc(0, 0, r, 0, Math.PI * 2)
  g.stroke()
}
function dial(g, i, value, label, range) {
  g.save()
  g.translate(128 + i * 256, 640)
  g.fillStyle = '#dedccb'
  for (let j = 0; j < 40; j++) {
    g.fillRect(-2, -118, 4, j % 5 ? 10 : 19)
    g.rotate(Math.PI / 20)
  }
  g.font = 'bold 36px monospace'
  g.fillText(label, 0, -34)
  g.fillText(value, 0, 59)
  g.rotate((value / range) * 2 * Math.PI)
  g.fillStyle = '#fff5d1'
  g.fill(new Path2D('M0 -110 L6 12 H-6Z'))
  g.restore()
}
function panel(g, v, h, b, angle, bank, vs, f) {
  g.fillStyle = '#090e10'
  g.fillRect(0, 0, 1024, 768)
  g.lineWidth = 5
  g.save()
  g.translate(256, 256)
  g.strokeStyle = '#237d4d'
  for (const r of [66, 132, 202]) circle(g, r)
  g.stroke(new Path2D('M-207 0H207 M0 -207V207'))
  g.font = 'bold 37px monospace'
  g.fillStyle = '#8cff99'
  g.fillText('N', 0, -213)
  g.rotate((b * Math.PI) / 180)
  g.fill(new Path2D('M0 -35 L20 24 L0 15 L-20 24Z'))
  g.restore()
  g.fillStyle = '#82faae'
  g.font = 'bold 54px monospace'
  const fuel = Math.round((100 * f.fuel) / f.settings.boostCapacity)
  const rows = [
    'V/S ' + vs,
    'PIT ' + Math.round(angle) + '°',
    'BNK ' + Math.round((bank * 180) / Math.PI) + '°',
    (f.boosting ? 'BURN ' : 'AB ') + fuel + '%',
    'SAFE',
    'GUN ' + stores.ammo + '  MSL ' + stores.missiles,
  ]
  rows.forEach((r, i) => g.fillText(r, 768, 62 + i * 80, 480))
  g.fillRect(563, 323, 4.1 * fuel, 13)
  dial(g, 0, v, 'KT', 1000)
  dial(g, 1, h, 'FT', 1000)
  dial(g, 3, vs, 'FPM', 180000)
  g.save()
  g.translate(640, 640)
  g.strokeStyle = '#79828a'
  circle(g, 116)
  g.clip()
  g.save()
  g.rotate(bank)
  g.fillStyle = '#2860a0'
  g.fillRect(-150, -150, 300, 300)
  g.fillStyle = '#67442b'
  g.fillRect(-150, angle * 1.25, 300, 300)
  g.fillStyle = 'white'
  for (let j = -3; j <= 3; j++)
    g.fillRect(j ? -30 : -130, angle * 1.25 + j * 25, j ? 60 : 260, 3)
  g.restore()
  g.strokeStyle = '#ffcf67'
  g.stroke(new Path2D('M-95 0 H-24 L0 15 L24 0 H95'))
  g.restore()
}
function symbology(g, v, h, b, pitch, bank) {
  g.clearRect(0, 0, 1024, 1024)
  g.save()
  g.translate(512, 367)
  g.fillStyle = g.strokeStyle = '#95ff91'
  g.shadowColor = '#002e14'
  g.shadowBlur = 3
  g.lineWidth = 7
  g.font = 'bold 81px monospace'
  g.fillText(String(Math.round(b) % 360).padStart(3, '0') + '°', 0, -224)
  g.font = 'bold 64px monospace'
  g.fillText('KT', -360, -63)
  g.fillText('FT', 360, -63)
  g.font = 'bold 81px monospace'
  g.fillText(v, -360, 31, 242)
  g.fillText(h, 360, 31, 266)
  circle(g, 38)
  g.stroke(new Path2D('M-99 0H-38 M38 0H99 M0 38V71'))
  g.beginPath()
  g.rect(-204, -175, 408, 610)
  g.clip()
  g.rotate(bank)
  g.font = 'bold 46px monospace'
  for (let mark = -90; mark <= 90; mark += 10) {
    const y = (pitch - mark) * 16
    if (Math.abs(y) < 66) continue
    g.fillRect(-92, y, 184, 6)
    g.fillText(mark, 151, y + 15)
  }
  g.restore()
}
export function avionics(glass) {
  const atlas = screen(512),
    hud = screen(384)
  const g = atlas.g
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
  const display = new T.Mesh(
    new T.PlaneGeometry(0.252, 0.269),
    new T.MeshBasicMaterial({
      map: hud.map,
      transparent: true,
      depthWrite: false,
    }),
  )
  display.position.z = 0.004
  display.renderOrder = 4
  glass.add(display)
  const attitude = new T.Euler()
  let bearing = 0,
    elapsed = 1
  function update(jet, flight, dt) {
    elapsed += dt
    if (elapsed < 1 / 30) return
    elapsed %= 1 / 30
    attitude.setFromQuaternion(jet.quaternion, 'YXZ')
    bearing = heading(jet.quaternion, bearing)
    const pitch = T.MathUtils.radToDeg(attitude.x)
    const v = knots(flight.speed),
      h = feet(jet.position.y)
    panel(
      g,
      v,
      h,
      bearing,
      pitch,
      attitude.z,
      feet(60 * flight.speed * Math.sin(attitude.x)),
      flight,
    )
    symbology(hud.g, v, h, bearing, pitch, attitude.z)
    atlas.map.needsUpdate = hud.map.needsUpdate = true
  }
  return { update, material: new T.MeshBasicMaterial({ map: atlas.map }) }
}
