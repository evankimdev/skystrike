import { Look, bindLook } from './look.js'
import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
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
  tilt = new Quaternion()
  right = new Vector3()
  orbitDirection = new Vector3()
  camera = this.chase.camera
  cockpit = false
  back = false

  constructor(jet, canvas, skyTextures) {
    this.interior = cockpitScene(jet, skyTextures)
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

  update(jet, dt, dead = false) {
    this.inside = this.cockpit && !dead
    jet.visible = !this.inside && !dead
    this.look.update(dt)
    this.chase.update(jet, dt)
    this.camera = this.inside
      ? this.pilot
      : this.back
        ? this.rear
        : this.chase.camera
    const cam = this.camera
    if (this.inside) {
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
        .multiplyScalar(1 + 0.065 * this.chase.maneuver)
        .applyQuaternion(this.chase.viewBoom)
        .add(jet.position)
      cam.up.set(0, 1, 0).applyQuaternion(this.chase.viewUp)
      cam.lookAt(this.chase.desiredFocus)
    }
    if (!this.inside && (this.look.yaw || this.look.pitch)) {
      // Rotate position and aim by the same arc about the aircraft centre.
      // Bound the elevation, including the resting boom angle, at the poles.
      this.right.set(1, 0, 0).applyQuaternion(cam.quaternion)
      const elevation = Math.asin(
        MathUtils.clamp(
          cam.getWorldDirection(this.orbitDirection).dot(cam.up),
          -1,
          1,
        ),
      )
      const tilt = MathUtils.clamp(
        this.look.pitch,
        -1.56 - elevation,
        1.56 - elevation,
      )
      this.orbit
        .setFromAxisAngle(cam.up, this.look.yaw)
        .multiply(this.tilt.setFromAxisAngle(this.right, tilt))
      cam.quaternion.premultiply(this.orbit)
      cam.position
        .sub(jet.position)
        .applyQuaternion(this.orbit)
        .add(jet.position)
    }
  }

  render(renderer, scene, clouds, time) {
    renderer.info.reset()
    this.interior.sun.intensity =
      (clouds(renderer, this.camera, time) * 3.15) / 4.15
    renderer.render(scene, this.camera)
    if (!this.inside) return
    // Local metre-scale depth pass keeps millimetre details stable over long flights.
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.interior.scene, this.eye)
    renderer.autoClear = true
  }
}
