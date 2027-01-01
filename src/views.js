import { Look, bindLook } from './look.js'
import { Euler, PerspectiveCamera, Quaternion } from 'three'
import { ChaseCamera } from './chase-camera.js'
import { cockpitScene } from './cockpit.js'

export class Views {
  chase = new ChaseCamera()
  rear = new PerspectiveCamera(32, 1, 4, 42000)
  // Separate depth ranges for the landscape and the complete local jet.
  pilot = new PerspectiveCamera(69, 1, 4, 42000)
  eye = new PerspectiveCamera(69, 1, 0.012, 80)
  look = new Look()
  orbit = new Quaternion()
  angles = new Euler()
  inverse = new Quaternion()
  camera = this.chase.camera
  cockpit = false
  back = false

  constructor(jet, canvas) {
    this.interior = cockpitScene(jet)
    bindLook(this, canvas)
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
    jet.visible = !this.cockpit
    this.look.update(dt)
    this.chase.update(jet, dt)
    this.camera = this.cockpit
      ? this.pilot
      : this.back
        ? this.rear
        : this.chase.camera
    const cam = this.camera
    if (this.cockpit) {
      const eye = this.eye
      eye.position.copy(this.interior.anchor.position)
      eye.rotation.set(-0.36 + this.look.pitch, this.look.yaw, 0, 'YXZ')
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
    } else if (this.look.yaw || this.look.pitch) {
      // Rotate both boom and camera about the aircraft in chase coordinates.
      this.inverse.copy(cam.quaternion).invert()
      this.orbit.setFromEuler(
        this.angles.set(this.look.pitch, this.look.yaw, 0, 'YXZ'),
      )
      cam.quaternion.multiply(this.orbit)
      this.orbit.copy(cam.quaternion).multiply(this.inverse)
      cam.position
        .sub(jet.position)
        .applyQuaternion(this.orbit)
        .add(jet.position)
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
