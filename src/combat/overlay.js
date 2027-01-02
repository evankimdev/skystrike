import { radarPoint } from './radar.js'
import { killFeed } from './feed.js'
import { Vector2, Vector3 } from 'three'
import { clearPath } from './weapons.js'
import { gunSight } from './aim.js'

export function combatHud(hud, game) {
  const p = game.player
  const root = document.createElement('div')
  root.id = 'combat'
  document.body.append(root)
  function label(name) {
    const el = document.createElement('div')
    el.className = name
    root.append(el)
    return el
  }
  const feed = killFeed(root)
  const score = label('score'),
    countdown = label('respawn'),
    sight = hud.querySelector('.reticle')
  const contacts = game.actors.slice(1).map((a) => {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    dot.setAttribute('r', 5)
    dot.setAttribute('fill', '#ff786c')
    hud.querySelector('.radar').append(dot)
    return { a, dot, marker: label('contact'), plate: label('nameplate') }
  })
  const health = hud.querySelector('#health'),
    hp = hud.querySelector('#hp'),
    ammo = hud.querySelector('#ammo')
  const icons = hud.querySelectorAll('.missile')
  const v = new Vector3(),
    point = new Vector2()
  function write(el, value) {
    if (el.textContent !== String(value)) el.textContent = value
  }
  let lastHp = p.hp
  return (camera, inside) => {
    feed(game.feed)
    const origin = p.jet.position
    if (lastHp > p.hp)
      root.animate(
        [{ boxShadow: 'inset 0 0 8vw #e32220aa' }, { boxShadow: 'none' }],
        420,
      )
    lastHp = p.hp
    write(hp, Math.ceil(p.hp))
    write(ammo, p.ammo)
    health.style.transform = 'scaleX(' + p.hp / game.settings.health + ')'
    icons.forEach((icon, i) => icon.classList.toggle('filled', i < p.missiles))
    write(score, 'K ' + p.kills + '  /  D ' + p.deaths)
    countdown.hidden = !p.dead
    if (p.dead) write(countdown, 'RESPAWN IN ' + Math.ceil(p.dead))
    const w = innerWidth / 2,
      h = innerHeight / 2
    function place(el, x, y) {
      el.style.transform =
        'translate(' +
        Math.round(x + w) +
        'px,' +
        Math.round(y + h) +
        'px) translate(-50%,-50%)'
    }
    const visible = !inside && !p.dead && gunSight(game, camera, v)
    sight.style.visibility = visible ? 'visible' : 'hidden'
    if (visible)
      sight.style.transform = 'translate(' + w * v.x + 'px,' + -h * v.y + 'px)'
    const used = []
    for (const { a, dot, marker, plate } of contacts) {
      plate.hidden = true
      if (a.inactive) {
        dot.style.display = 'none'
        marker.hidden = true
        continue
      }
      v.subVectors(a.jet.position, origin)
      const distance = v.length()
      const inRange = radarPoint(
        point,
        origin,
        a.jet.position,
        game.settings.radarRange,
        95,
      )
      dot.style.display = a.dead || !inRange ? 'none' : ''
      dot.setAttribute('cx', point.x)
      dot.setAttribute('cy', point.y)
      marker.hidden = !!(p.dead || a.dead)
      if (marker.hidden) {
        marker.className = 'contact'
        continue
      }
      v.copy(a.jet.position).applyMatrix4(camera.matrixWorldInverse)
      const behind = v.z >= 0
      if (behind) v.z = -1
      v.applyMatrix4(camera.projectionMatrix)
      let x = w * v.x,
        y = -h * v.y
      const edge = Math.max(Math.abs(x) / (w - 32), Math.abs(y) / (h - 40))
      if (behind || edge > 1) {
        marker.className = 'contact arrow'
        if (edge < 0.001) {
          x = 0
          y = h - 40
        } else {
          x /= edge
          y /= edge
        }
        marker.style.setProperty('--angle', Math.atan2(y, x) + 'rad')
        write(marker, '')
      } else {
        // Limit the expensive terrain ray to rendered contacts. Off-screen
        // bearings remain available at any range, even behind terrain.
        if (
          distance >= 5500 ||
          !clearPath(camera.position, a.jet.position, game.height)
        ) {
          marker.hidden = true
          continue
        }
        const selected = p.target === a
        marker.className = 'contact' + (selected ? ' target' : '')
        const status = selected
          ? p.lock >= 1 && p.launch <= 0
            ? 'LOCK '
            : Math.floor(
                100 *
                  Math.min(p.lock, 1 - p.launch / game.settings.launchDelay),
              ) + '% '
          : ''
        write(marker, status + Math.round(distance) + ' m')
        const size = Math.min(16, Math.max(11, 16 - distance * 0.002))
        // Offset above the projected silhouette, allowing for wing span in a bank.
        const extent =
          (5 * h * camera.projectionMatrix.elements[5]) / Math.max(1, distance)
        let py = y - Math.max(29, extent + 14)
        let px = x
        if (
          inside &&
          Math.abs(x) < h * 0.36 &&
          Math.abs(y + h * 0.55) < h * 0.22
        )
          py = Math.min(py, -h * 0.77)
        for (const prior of used)
          if (Math.abs(prior.x - px) < 92 && Math.abs(prior.y - py) < 23)
            py = prior.y - 24
        // Leave the central heading tape clear at high elevations.
        if (!inside && py + h < 104 && Math.abs(px) < Math.min(w * 0.44, 180)) {
          // Keep labels with their contacts when the compass blocks the top.
          py = y + 49
        }
        if (
          py + h >= 14 &&
          !(py + h < 135 && Math.abs(px) > w - 144 && !inside)
        ) {
          plate.hidden = false
          plate.style.fontSize = size + 'px'
          write(plate, a.name)
          place(plate, px, py)
          used.push({ x: px, y: py })
        }
      }
      place(marker, x, y)
    }
  }
}
