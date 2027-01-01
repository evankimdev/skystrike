import { Vector3 } from 'three'
import { clearPath } from './weapons.js'
import { nose, muzzle } from './rules.js'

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
  const score = label('score'),
    countdown = label('respawn'),
    sight = label('pipper')
  const contacts = game.actors.slice(1).map((a) => {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    dot.setAttribute('r', 5)
    dot.setAttribute('fill', '#ff786c')
    hud.querySelector('.radar').append(dot)
    return { a, dot, marker: label('contact') }
  })
  const health = hud.querySelector('#health'),
    hp = hud.querySelector('#hp'),
    ammo = hud.querySelector('#ammo')
  const icons = hud.querySelectorAll('.missile')
  const v = new Vector3()
  function write(el, value) {
    if (el.textContent !== String(value)) el.textContent = value
  }
  let lastHp = p.hp
  return (camera, inside) => {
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
    v.copy(nose)
      .multiplyScalar(550)
      .add(muzzle)
      .applyQuaternion(p.jet.quaternion)
      .add(origin)
      .project(camera)
    sight.hidden = inside || !!p.dead || v.z > 1 || v.z < 0
    if (!sight.hidden) place(sight, w * v.x, -h * v.y)
    for (const { a, dot, marker } of contacts) {
      v.subVectors(a.jet.position, origin)
      const distance = v.length()
      const r = game.settings.radarRange
      dot.style.display = a.dead || Math.hypot(v.x, v.z) > r ? 'none' : ''
      dot.setAttribute('cx', (95 * v.x) / r)
      dot.setAttribute('cy', (95 * v.z) / r)
      marker.hidden = !!(
        p.dead ||
        a.dead ||
        distance > 5500 ||
        !clearPath(camera.position, a.jet.position, game.height)
      )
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
      }
      place(marker, x, y)
    }
  }
}
