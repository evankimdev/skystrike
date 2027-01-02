import { radarPoint } from './combat/radar.js'
import * as T from 'three'
import { heading, feet, knots } from './instruments.js'

function screen(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const map = new T.CanvasTexture(c)
  map.flipY = false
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
const contact = new T.Vector2()
function panel(left, right, horizon, b, angle, bank, vs, f) {
  let g = left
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
  const game = f.combat,
    stores = game.player
  for (const a of game.actors) {
    if (!a.id || a.dead) continue
    if (
      radarPoint(
        contact,
        stores.jet.position,
        a.jet.position,
        game.settings.radarRange,
        202,
      )
    )
      g.fillRect(contact.x - 10, contact.y - 10, 20, 20)
  }
  g.rotate((b * Math.PI) / 180)
  g.fill(new Path2D('M0 -35 L20 24 L0 15 L-20 24Z'))
  g.restore()
  g = right
  g.fillStyle = '#090e10'
  g.fillRect(512, 0, 512, 512)
  g.fillStyle = '#82faae'
  g.font = 'bold 54px monospace'
  const fuel = Math.round((100 * f.fuel) / f.settings.boostCapacity)
  const rows = [
    'V/S ' + vs,
    'PIT ' + Math.round(angle) + '°',
    'BNK ' + Math.round((bank * 180) / Math.PI) + '°',
    (f.boosting ? 'BURN ' : 'AB ') + fuel + '%',
    'HP ' + Math.ceil(stores.hp) + (stores.lock === 1 ? ' LOCK' : ''),
    'GUN ' + stores.ammo + '  MSL ' + stores.missiles,
  ]
  rows.forEach((r, i) => g.fillText(r, 768, 62 + i * 80, 480))
  g.fillRect(563, 323, 4.1 * fuel, 13)
  g = horizon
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
function symbology(g, v, h, b, pitch, bank, stalled) {
  g.clearRect(0, 0, 1024, 1024)
  g.fillStyle = 'rgba(16,64,83,.31)'
  g.fillRect(0, 0, 1024, 1024)
  g.save()
  g.translate(512, 233)
  g.fillStyle = g.strokeStyle = '#95ff91'
  g.shadowColor = '#002e14'
  g.shadowBlur = 3
  g.lineWidth = 7
  // The GLB combiner triangles provide the only outer clip.
  g.save()
  g.rotate(bank)
  g.font = 'bold 46px monospace'
  for (let mark = -90; mark <= 90; mark += 10) {
    const y = (pitch - mark) * 16
    if (Math.abs(y) < 66) continue
    g.fillRect(-92, y, 184, 6)
    g.fillText(mark, 151, y + 15)
  }
  g.restore()
  // Give individual glyphs a contrasting outline at ladder crossings.
  function label(text, x, y, width = 1024) {
    g.strokeStyle = '#103721'
    g.strokeText(text, x, y, width)
    g.fillText(text, x, y, width)
  }
  g.font = 'bold 81px monospace'
  label(String(Math.round(b) % 360).padStart(3, '0') + '°', 0, -128)
  g.font = 'bold 64px monospace'
  label('KT', -331, -63)
  label('FT', 331, -63)
  g.font = 'bold 81px monospace'
  label(v, -331, 31, 242)
  label(h, 331, 31, 266)
  g.strokeStyle = g.fillStyle
  circle(g, 38)
  g.stroke(new Path2D('M-99 0H-38 M38 0H99 M0 38V71'))
  if (stalled) {
    g.fillStyle = '#420d0ee0'
    g.fillRect(-195, 192, 390, 117)
    g.fillStyle = '#ffad64'
    g.font = 'bold 101px monospace'
    g.fillText('STALL', 0, 285)
  }
  g.restore()
}

export function avionics(model) {
  const node = (name) => model.getObjectByName(name)
  function bind(name, size, transparent = false) {
    const mesh = node(name)
    const { g, map } = screen(size)
    mesh.material = new T.MeshBasicMaterial({
      map,
      transparent,
      depthWrite: !transparent,
      toneMapped: false,
    })
    if (transparent) mesh.renderOrder = 2
    return { g, map }
  }
  const left = bind('MFD_Left', 256),
    right = bind('MFD_Right', 256),
    hud = bind('HUD_Glass', 384, true)
  left.g.scale(2, 2)
  right.g.scale(2, 2)
  right.g.translate(-512, 0)
  // Remap just the attitude card to its own live pitch/roll face.
  const card = node('Attitude_Indicator')
  card.geometry = card.geometry.clone()
  const { position, uv } = card.geometry.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, 0.5 + position.getX(i) / 0.092, 0.5 - position.getY(i) / 0.092)
  const horizon = bind('Attitude_Indicator', 128)
  horizon.g.scale(4, 4)
  horizon.g.translate(-512, -512)
  const speed = node('Airspeed_Needle'),
    alt = node('Altitude_Needle'),
    climb = node('Vertical_Speed_Needle')
  const compass = node('Heading_Indicator'),
    stick = node('Control_Stick'),
    throttle = node('Throttle')
  const attitude = new T.Euler()
  let bearing = 0,
    elapsed = 1
  return (jet, flight, dt) => {
    attitude.setFromQuaternion(jet.quaternion, 'YXZ')
    bearing = heading(jet.quaternion, bearing)
    const pitch = T.MathUtils.radToDeg(attitude.x)
    const v = knots(flight.speed),
      h = feet(jet.position.y),
      vs = feet(60 * flight.verticalSpeed)
    speed.rotation.z = (-v * Math.PI) / 500
    alt.rotation.z = (-h * Math.PI) / 500
    climb.rotation.z = (-vs * Math.PI) / 90000
    compass.rotation.z = T.MathUtils.degToRad(bearing)
    stick.rotation.x = (flight.pitchVelocity / flight.settings.pitchRate) * 0.18
    stick.rotation.z = (flight.rollVelocity / flight.settings.rollRate) * 0.22
    throttle.rotation.x =
      -0.35 *
      T.MathUtils.smoothstep(
        flight.speed,
        flight.settings.cruiseSpeed,
        flight.settings.cruiseSpeed * flight.settings.boostMultiplier,
      )
    elapsed += dt
    if (elapsed < 1 / 30) return
    elapsed %= 1 / 30
    panel(left.g, right.g, horizon.g, bearing, pitch, attitude.z, vs, flight)
    symbology(hud.g, v, h, bearing, pitch, attitude.z, flight.stalled)
    left.map.needsUpdate =
      right.map.needsUpdate =
      horizon.map.needsUpdate =
      hud.map.needsUpdate =
        true
  }
}
