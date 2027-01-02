// Standard Gamepad mapping. Labels vary by controller, physical positions do not.
export const mapping = {
  pitch: 1,
  yaw: 0,
  lookX: 2,
  lookY: 3,
  boost: 1,
  flare: 0,
  select: 0,
  camera: 3,
  left: 4,
  right: 5,
  launch: 6,
  fire: 7,
  board: 8,
  menu: 9,
  back: 11,
}
const actions = [
  'select',
  'boost',
  'flare',
  'camera',
  'left',
  'right',
  'launch',
  'fire',
  'board',
  'menu',
  'back',
]

function stick(x = 0, y = 0, dead = 0.15) {
  const radius = Math.hypot(x, y)
  if (!Number.isFinite(radius) || radius <= dead) return [0, 0]
  const scale = (Math.min(radius, 1) - dead) / ((1 - dead) * radius)
  return [x * scale, y * scale]
}

// Stabilize tiny variations so the existing smooth flight ramps can finish.
function axis(value, previous) {
  if (
    value &&
    previous &&
    Math.abs(previous - value) < 0.015 &&
    Math.abs(value) < 0.999
  )
    return previous
  return Math.round(value * 64) / 64 || 0
}

export class GamepadInput {
  constructor(layout = mapping) {
    this.layout = layout
    this.reset()
  }
  reset() {
    this.device = null
    this.down = 0
    this.pitch = this.yaw = 0
  }
  sample(pad) {
    if (!pad || pad.connected === false || pad.mapping !== 'standard') {
      this.reset()
      return null
    }
    const m = this.layout
    const device = pad.index + ' ' + pad.id
    if (device !== this.device) this.reset()
    this.device = device
    const [x, y] = stick(pad.axes[m.yaw], pad.axes[m.pitch])
    const [lookX, lookY] = stick(pad.axes[m.lookX], pad.axes[m.lookY], 0.13)
    this.pitch = axis(y, this.pitch)
    this.yaw = axis(-x, this.yaw)
    let mask = 0
    for (const action of actions) {
      const index = m[action],
        b = pad.buttons[index],
        bit = 1 << index
      if (b && (b.pressed || b.value > (this.down & bit ? 0.15 : 0.35)))
        mask |= bit
    }
    const fresh = mask & ~this.down
    this.down = mask
    const held = (action) => !!(mask & (1 << m[action]))
    const pressed = (action) => !!(fresh & (1 << m[action]))
    return {
      ps:
        /playstation|dualshock|dualsense|wireless controller|054c|sony/i.test(
          pad.id,
        ) && !/xbox/i.test(pad.id),
      active: !!(mask || x || y || lookX || lookY),
      pitch: this.pitch,
      yaw: this.yaw,
      lookX,
      lookY,
      roll: Number(held('left')) - Number(held('right')),
      fire: held('fire'),
      boost: held('boost'),
      board: held('board'),
      back: held('back'),
      launch: pressed('launch'),
      flare: pressed('flare'),
      camera: pressed('camera'),
      menu: pressed('menu'),
      select: pressed('select'),
    }
  }
}

export function mergeControls(input, keys, keyboardFire, pad) {
  for (const name of ['pitch', 'yaw', 'roll'])
    input[name] = keys[name] || pad?.[name] || 0
  input.boost = keys.boost || !!pad?.boost
  input.fire = keyboardFire || !!pad?.fire
  if (pad?.launch) input.launch = true
  if (pad?.flare) input.flare++
}

export function controller() {
  const reader = new GamepadInput()
  let focused = true,
    unavailable = false
  window.addEventListener('blur', () => {
    focused = false
  })
  window.addEventListener('focus', () => {
    focused = true
  })
  return () => {
    if (unavailable || !navigator.getGamepads) return null
    let pads
    try {
      pads = navigator.getGamepads()
    } catch {
      unavailable = true
      return null
    } // Embedded browser policy.
    let pad
    for (const p of pads) {
      if (p?.connected && p.mapping === 'standard') {
        pad = p
        break
      }
    }
    const input = reader.sample(pad)
    return focused && !document.hidden ? input : null
  }
}
