import { PerspectiveCamera, Quaternion } from 'three'
import { ChaseCamera } from './chase-camera.js'
import { cockpitScene } from './cockpit.js'

export class Views {
  chase = new ChaseCamera()
  rear = new PerspectiveCamera(32, 1, 4, 42000)
  // Clip the coarse baked interior only in the world pass.
  pilot = new PerspectiveCamera(81, 1, 1.8, 42000)
  eye = new PerspectiveCamera(81, 1, 0.015, 4)
  look = new Quaternion()
  camera = this.chase.camera
  cockpit = false
  back = false

  constructor(jet) {
    this.interior = cockpitScene(jet)
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'KeyB') this.back = true
      if (e.code === 'KeyC') this.cockpit = !this.cockpit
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
    for (const camera of [this.pilot, this.eye]) {
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    }
  }

  update(jet, dt) {
    this.chase.update(jet, dt)
    this.camera = this.cockpit
      ? this.pilot
      : this.back
        ? this.rear
        : this.chase.camera
    const cam = this.camera
    if (this.cockpit) {
      // Aircraft-local eye and head pose. Lean around the ejection seat when looking aft.
      const eye = this.eye
      eye.position.set(this.back ? 0.21 : 0, 0.92, this.back ? -4.1 : -3.98)
      eye.rotation.set(
        this.back ? -0.045 : -0.175,
        this.back ? Math.PI + 0.32 : 0,
        0,
        'YXZ',
      )
      eye.quaternion.multiply(this.look)
      cam.position
        .copy(eye.position)
        .applyQuaternion(jet.quaternion)
        .add(jet.position)
      cam.quaternion.copy(jet.quaternion).multiply(eye.quaternion)
      this.interior.sun.position
        .copy(this.interior.lightDirection)
        .applyQuaternion(this.interior.inverse.copy(jet.quaternion).invert())
        .add(this.interior.sun.target.position)
    } else if (cam === this.rear) {
      cam.position
        .set(0, 6, -34)
        .applyQuaternion(jet.quaternion)
        .add(jet.position)
      cam.up.set(0, 1, 0).applyQuaternion(jet.quaternion)
      cam.lookAt(jet.position)
    }
  }

  render(renderer, scene) {
    renderer.info.reset()
    renderer.render(scene, this.camera)
    if (!this.cockpit) return
    // Local metre-scale depth pass keeps millimetre details stable over long flights.
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.interior.scene, this.eye)
    renderer.autoClear = true
  }
}
