import { PerspectiveCamera } from 'three'
import { ChaseCamera } from './chase-camera.js'
import { cockpitPanel } from './panel.js'

export class Views {
  chase = new ChaseCamera()
  rear = new PerspectiveCamera(32, 1, 4, 42000)
  pilot = new PerspectiveCamera(52, 1, 1, 42000)
  camera = this.chase.camera
  cockpit = false
  back = false
  shade = 0

  constructor(canvas) {
    this.panel = cockpitPanel()
    this.veil = document.createElement('div')
    this.veil.style.cssText =
      'position:fixed;inset:0;background:#07101b;opacity:0;pointer-events:none'
    canvas.after(this.panel, this.veil)
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'KeyB') this.back = true
      if (e.code === 'KeyC' && !this.back) this.cockpit = !this.cockpit
    })
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyB') this.back = false
    })
    window.addEventListener('blur', () => {
      this.back = false
    })
    document.addEventListener('visibilitychange', () => {
      this.back = false
    })
  }

  resize(aspect) {
    this.chase.resize(aspect)
    this.rear.copy(this.chase.camera)
    this.pilot.aspect = aspect
    this.pilot.updateProjectionMatrix()
  }

  update(jet, dt) {
    // Keep the chase filters warm even while looking elsewhere.
    this.chase.update(jet, dt)
    const next = this.back
      ? this.rear
      : this.cockpit
        ? this.pilot
        : this.chase.camera
    // Dip through dark instead of sweeping the camera through the fuselage.
    if (next !== this.camera || this.shade) {
      this.shade = Math.min(
        1,
        Math.max(0, this.shade + dt * (next === this.camera ? -10 : 16)),
      )
      if (this.shade === 1) this.camera = next
      this.veil.style.opacity = this.shade
    }
    const cam = this.camera
    const inside = cam === this.pilot
    jet.visible = !inside
    if (this.panel.hidden !== !inside) this.panel.hidden = !inside
    if (inside) {
      cam.position
        .set(0, 0.91, -4.16)
        .applyQuaternion(jet.quaternion)
        .add(jet.position)
      cam.quaternion.copy(jet.quaternion)
    } else if (cam === this.rear) {
      cam.position
        .set(0, 6, -34)
        .applyQuaternion(jet.quaternion)
        .add(jet.position)
      cam.up.set(0, 1, 0).applyQuaternion(jet.quaternion)
      cam.lookAt(jet.position)
    }
  }
}
