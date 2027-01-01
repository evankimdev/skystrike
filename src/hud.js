import { heading, feet, knots } from './instruments.js'
import './hud.css'

const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const ticks = Array.from({ length: 117 }, (_, i) => {
  const degree = (i - 18) * 4.5
  const x = degree * 2.6
  const major = i % 10 === 8
  return `<path d="M${x} 44v-${major ? 16 : i % 5 === 3 ? 11 : 6}" stroke="white" opacity="${major ? 1 : 0.7}"/>
  ${major ? `<text x="${x}" y="19">${directions[(degree / 45 + 8) % 8]}</text>` : ''}`
}).join('')

const jet =
  'M0 -17 Q2 -14 2 -4 L13 4 V7 L3 4 L3 10 L8 14 V16 L0 14 L-8 16 V14 L-3 10 L-3 4 L-13 7 V4 L-2 -4 Q-2 -14 0 -17Z'
function gauge(id, title) {
  return `<div class="gauge ${id}"><span>${title}</span>
    <svg viewBox="0 0 108 40" aria-hidden="true">
      <path d="M6 1H102L107 6V34L102 39H6L1 34V6Z" stroke="white" stroke-width="1.6" fill="#0c243c" fill-opacity=".22"/>
    </svg>
    <output id="${id}"></output></div>`
}

import { combatHud } from './combat/overlay.js'
export function mountHud(game) {
  const stores = game.player
  const hud = document.createElement('div')
  hud.id = 'hud'
  hud.innerHTML = `
  <div id="stall" hidden>STALL</div>
  <svg class="radar" viewBox="-115 -115 230 230" aria-label="Radar">
    <circle r="103" fill="#0c1e32" fill-opacity=".53" stroke="white" stroke-opacity=".75" stroke-width="1.5"/>
    <g fill="none" stroke="white" stroke-opacity=".19">
      <circle r="52" stroke-dasharray="2 5"/>
      <path d="M-76 0H-21M21 0H76M0 -76V-21M0 21V76"/>
    </g>
    ${Array.from({ length: 36 }, (_, i) => (i % 9 ? `<path transform="rotate(${i * 10})" d="M0 -103v5" stroke="white" opacity=".45"/>` : '')).join('')}
    <text y="-98">N</text><text x="103" y="5">E</text><text y="108">S</text><text x="-103" y="5">W</text>
    <path id="bearing" fill="#a8e2ff" stroke="#fff" d="${jet}"/>
  </svg>
  <div class="compass">
    <svg viewBox="-225 0 450 88">
      <g id="strip">${ticks}</g>
      <path d="M-5 48H5L0 54Z"/>
      <path d="M-39 54h78v33h-78Z" fill="#132e49" opacity=".32"/>
      <text id="heading" y="80"></text>
    </svg>
  </div>
  <div class="sights">
    ${gauge('speed', 'SPD')}
    <svg class="reticle" viewBox="-160 -90 320 180" fill="none" stroke="white" stroke-width="1.7">
      <g opacity=".77" stroke-width="1.3">
        <path d="M-126 -72 Q-164 0 -126 72 M126 -72 Q164 0 126 72"/>
        <path d="M-151 0h13 M151 0h-13 M-141 -37l6 2 M141 -37l-6 2 M-141 37l6 -2 M141 37l-6 -2"/>
      </g>
      <path d="M-145 -17Q-147 0 -145 17 M145 -17Q147 0 145 17" stroke-width="3.2"/>
      <circle r="20" stroke-dasharray="23.4 8.016" stroke-dashoffset="-4"/>
      <path d="M-39 0H-15M39 0H15M0 -34V-15M0 34V15"/>
      <circle r="2" fill="white" stroke="none"/>
    </svg>
    ${gauge('altitude', 'ALT')}
  </div>
  <div class="status">
    <svg viewBox="-18 -18 36 36" aria-label="Health"><path d="${jet}"/></svg>
    <div class="track"><div id="health"></div></div><strong id="hp">100</strong>
    <svg viewBox="-18 -18 36 36" aria-label="Afterburner"><path d="M-12 1L0 -10L12 1V-5L0 -16L-12 -5ZM-12 13L0 2L12 13V7L0 -4L-12 7Z"/></svg>
    <div class="track"><div id="boost"></div></div><strong id="charge"></strong>
  </div>
  <div class="stores">
    <svg class="missiles" viewBox="0 0 110 38" aria-label="Four missiles">
      ${Array.from({ length: stores.missiles })
        .map(
          (_, i) =>
            `<path class="missile filled" transform="translate(${13 + i * 28} 1)" d="M0 0L3 7V14L6 19V21L3 20V28L7 33V36L2 34H-2L-7 36V33L-3 28V20L-6 21V19L-3 14V7Z"/>`,
        )
        .join('')}
    </svg>
    <div class="ammo"><svg viewBox="0 0 20 36" aria-label="Ammunition"><path d="M5 13Q5 5 10 0Q15 5 15 13ZM4 15H16L18 20V30H2V20ZM2 32H18V35H2Z"/></svg><span id="ammo">${stores.ammo}</span></div>
  </div>`
  document.body.append(hud)
  const get = (id) => hud.querySelector('#' + id)
  const stall = get('stall')
  const speed = get('speed'),
    altitude = get('altitude'),
    bearing = get('bearing'),
    strip = get('strip')
  const degrees = get('heading'),
    boost = get('boost'),
    charge = get('charge')
  const format = new Intl.NumberFormat('en-US')
  let lastHeading = 0,
    lastFeet,
    lastSpeed,
    lastFuel,
    lastAngle
  const combat = combatHud(hud, game)
  return (aircraft, flight, inside, camera) => {
    combat(camera, inside)
    if (stall.hidden === flight.stalled) stall.hidden = !flight.stalled
    if (hud.hidden !== inside) hud.hidden = inside
    const v = knots(flight.speed),
      h = feet(aircraft.position.y)
    const fuel = flight.fuel / flight.settings.boostCapacity
    lastHeading = heading(aircraft.quaternion, lastHeading)
    const angle = Math.round(lastHeading * 10) / 10
    if (lastAngle !== angle) {
      bearing.setAttribute('transform', `rotate(${angle}) scale(.62)`)
      strip.setAttribute('transform', `translate(${-angle * 2.6} 0)`)
      degrees.textContent =
        String(Math.round(angle) % 360).padStart(3, '0') + '°'
      lastAngle = angle
    }
    if (lastFeet !== h) {
      altitude.textContent = format.format(h) + ' ft'
      lastFeet = h
    }
    if (lastSpeed !== v) {
      speed.textContent = v + ' kt'
      lastSpeed = v
    }
    if (lastFuel !== fuel) {
      boost.style.transform = `scaleX(${fuel})`
      charge.textContent = Math.round(fuel * 100)
      lastFuel = fuel
    }
  }
}
