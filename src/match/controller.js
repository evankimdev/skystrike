import { controller } from '../gamepad.js'

const xbox = ['A', 'B', 'Y', 'LB / RB', 'RT / LT', 'View', 'Menu']
const sony = ['✕', '○', '△', 'L1 / R1', 'R2 / L2', 'Share / Create', 'Options']

export function controllerUI(layer, resume, leave) {
  const poll = controller()
  const lobby = layer.querySelector('#lobby')
  const hints = lobby.querySelector('small')
  const original = hints.innerHTML
  const flare = layer.querySelector('#counter').firstChild
  const menu = document.createElement('div')
  menu.id = 'flightMenu'
  menu.hidden = true
  menu.innerHTML = `<section class="brief" role="dialog" aria-labelledby="flightTitle">
    <h2 id="flightTitle"></h2><p></p><dl></dl>
    <button>Resume flight</button><button class="secondary">Leave match</button>
  </section>`
  layer.append(menu)
  const [back, quit] = menu.querySelectorAll('button')
  back.onclick = resume
  quit.onclick = leave
  let mode,
    axis = 0,
    last
  function prompts(layout) {
    if (mode === layout) return
    mode = layout
    const [a, b, y, roll, weapons, view, start] = layout || xbox
    hints.innerHTML = layout
      ? `Left stick　 Navigate　  ${a}　 Select<br>${weapons}　 Guns / Missile　  ${b}　 Flares<br>${y}　 Camera　  ${start}　 Controls`
      : original
    flare.nodeValue = (layout ? b : 'F') + '   FLARES   '
    const bindings = layout
      ? ['Left stick', 'Right stick', 'R3', roll, weapons, a, b, y, view, start]
      : [
          'W S / A D',
          'Mouse',
          'B',
          'Q / E',
          'Space / M',
          'Shift',
          'F',
          'C',
          'Tab',
          'Esc',
        ]
    const labels = [
      'Pitch / yaw',
      'Free look',
      'Rear view',
      'Roll',
      'Guns / missile',
      'Afterburner',
      'Flares',
      'Camera',
      'Scores',
      'Resume',
    ]
    menu.querySelector('dl').innerHTML = bindings
      .map((key, i) => `<dt>${labels[i]}</dt><dd>${key}</dd>`)
      .join('')
  }
  prompts(null)
  const keyboard = () => prompts(null)
  window.addEventListener('keydown', keyboard)
  window.addEventListener('pointerdown', keyboard)
  window.addEventListener('mousemove', (e) => {
    if (e.movementX || e.movementY) keyboard()
  })
  function navigate(root, pad) {
    const direction = Math.abs(pad.pitch) > 0.55 ? Math.sign(pad.pitch) : 0
    const step = direction && !axis
    if (Math.abs(pad.pitch) < 0.25) axis = 0
    if (!step && !pad.select) return
    const options = [
      ...root.querySelectorAll('button:enabled,input,summary'),
    ].filter((el) => el.getClientRects().length)
    if (!options.length) return
    let i = options.indexOf(document.activeElement)
    if (step) {
      axis = direction
      i =
        i < 0
          ? direction > 0
            ? 0
            : options.length - 1
          : (i + direction + options.length) % options.length
    }
    const target = options[Math.max(0, i)]
    target.focus()
    if (pad.select) target.click()
  }
  return {
    show(open, offline) {
      menu.hidden = !open
      if (!open) {
        if (menu.contains(document.activeElement)) document.activeElement.blur()
        return
      }
      menu.querySelector('h2').textContent = offline
        ? 'Practice paused'
        : 'Flight controls'
      menu.querySelector('p').textContent = offline
        ? 'Offline practice'
        : 'Online match continues while this menu is open.'
      document.exitPointerLock?.()
      back.focus()
    },
    read(playing) {
      const pad = poll()
      if (!pad) {
        if (last) keyboard()
        last = null
        axis = 0
        return null
      }
      // A stationary held control should not steal prompts back from the mouse.
      if (
        pad.active &&
        (!last || Object.keys(pad).some((k) => pad[k] !== last[k]))
      )
        prompts(pad.ps ? sony : xbox)
      last = pad
      if (!playing || !menu.hidden) navigate(playing ? menu : lobby, pad)
      return pad
    },
  }
}
