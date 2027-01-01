import { MathUtils } from 'three'

const headLimit = MathUtils.degToRad(140)
export class Look {
  yaw = 0
  pitch = 0
  side = -1
  held = false
  transition = null

  reset() {
    this.yaw = this.pitch = 0
    this.transition = null
  }
  move(dx, dy, inside) {
    if (!this.held) return
    this.transition = null
    this.yaw -= dx * 0.003
    this.pitch = MathUtils.clamp(this.pitch - dy * 0.003, -1.55, 1.55)
    if (inside) {
      this.yaw = MathUtils.clamp(this.yaw, -headLimit, headLimit)
      this.pitch = MathUtils.clamp(this.pitch, -1.1, 1.75)
    } else this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw))
  }
  turn(back) {
    if (back) this.side *= -1
    this.transition = {
      from: this.yaw,
      tilt: this.pitch,
      to: back ? this.side * headLimit : 0,
      up: back ? 0.24 : 0,
      time: 0,
    }
  }
  update(dt) {
    const t = this.transition
    if (!t) return
    t.time += dt
    const f = MathUtils.smoothstep(t.time, 0, 0.24)
    this.yaw = MathUtils.lerp(t.from, t.to, f)
    this.pitch = MathUtils.lerp(t.tilt, t.up, f)
    if (f === 1) this.transition = null
  }
}

export function bindLook(view, canvas) {
  const look = view.look
  const locked = () => document.pointerLockElement === canvas
  const release = () => {
    look.held = false
    if (!view.back) look.turn(false)
  }
  const clear = () => {
    view.back = false
    release()
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('mousedown', (e) => {
    if (!locked()) canvas.requestPointerLock?.()?.catch(() => {})
    if (e.button === 2) look.held = true
  })
  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) release()
  })
  document.addEventListener('pointerlockchange', () => {
    if (!locked()) release()
  })
  document.addEventListener('mousemove', (e) => {
    if (locked() && !view.back)
      look.move(e.movementX, e.movementY, view.cockpit)
  })
  window.addEventListener('keydown', (e) => {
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
      look.turn(false)
    }
  })
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
}
