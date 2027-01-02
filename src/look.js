import { MathUtils } from 'three'

const headLimit = MathUtils.degToRad(140)
const sensitivity = 0.0015
export class Look {
  side = -1
  constructor() {
    this.reset()
  }

  reset() {
    this.yaw = this.pitch = this.homeYaw = this.homePitch = 0
    this.transition = null
    this.idle = Infinity
  }

  move(dx, dy, inside) {
    if (!dx && !dy) return
    // A mouse delta interrupts idle recentering. During a shoulder turn it
    // adjusts the destination instead of snapping out of the animation.
    const t = this.transition?.shoulder ? this.transition : null
    let yaw = (t ? t.to : this.yaw) - dx * sensitivity
    let pitch = (t ? t.up : this.pitch) - dy * sensitivity
    if (inside) {
      yaw = MathUtils.clamp(yaw, -headLimit, headLimit)
      pitch = MathUtils.clamp(pitch, -1.1, 1.75)
    } else {
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
      pitch = MathUtils.clamp(pitch, -1.55, 1.55)
    }
    if (t) {
      t.to = yaw
      t.up = pitch
    } else {
      this.transition = null
      this.yaw = yaw
      this.pitch = pitch
    }
    this.idle = 0
  }

  turn(back) {
    if (back) this.side *= -1
    this.homeYaw = back ? this.side * headLimit : 0
    this.homePitch = back ? 0.24 : 0
    this.center(true)
  }

  center(shoulder = false) {
    this.idle = Infinity
    this.transition = {
      from: this.yaw,
      tilt: this.pitch,
      to: this.homeYaw,
      up: this.homePitch,
      time: 0,
      shoulder,
    }
  }

  update(dt) {
    if (this.idle < 1) {
      this.idle += dt
      if (this.idle >= 1) {
        dt = this.idle - 1
        this.center()
      }
    }
    const t = this.transition
    if (!t) return
    t.time += dt
    const f = MathUtils.smoothstep(t.time, 0, t.shoulder ? 0.24 : 0.48)
    this.yaw = MathUtils.lerp(t.from, t.to, f)
    this.pitch = MathUtils.lerp(t.tilt, t.up, f)
    if (f === 1) this.transition = null
  }
}

export function bindLook(view, canvas) {
  const look = view.look
  const locked = () => document.pointerLockElement === canvas
  function clear() {
    view.back = false
    look.turn(false)
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('mousedown', () => {
    if (!locked()) canvas.requestPointerLock?.()?.catch(() => {})
  })
  document.addEventListener('pointerlockchange', () => {
    if (!locked()) look.center()
  })
  document.addEventListener('mousemove', (e) => {
    if (locked()) look.move(e.movementX, e.movementY, view.cockpit)
  })
  window.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('briefing')) return
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'Escape' && locked()) document.exitPointerLock()
    if (e.code === 'KeyC') {
      view.cockpit = !view.cockpit
      look.reset()
      if (view.back && view.cockpit) look.turn(true)
    }
    if (e.code === 'KeyB' && !view.back) {
      view.back = true
      if (view.cockpit) look.turn(true)
      else look.reset()
    }
  })
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyB' && view.back) {
      view.back = false
      if (view.cockpit) look.turn(false)
      else look.reset()
    }
  })
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
}
