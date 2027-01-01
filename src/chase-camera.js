import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'

// Model-local distances. The engine axis is at Y = -0.175, forward is -Z.
export const chaseSettings = {
  height: 10.1,
  distance: 36.2,
  targetOffset: new Vector3(0, 0, 0),
  horizontalFov: 39.9, // degrees
  screenY: 0.703, // fraction from the top
}

export class ChaseCamera {
  camera = new PerspectiveCamera(32, 1, 4, 42000)
  orientation = new Quaternion()
  desiredPosition = new Vector3()
  desiredFocus = new Vector3()

  constructor(settings = chaseSettings) {
    this.settings = settings
    this.resize(1)
  }

  resize(aspect) {
    const { horizontalFov, screenY } = this.settings
    // On ultrawide screens reserve enough vertical space for the exhaust.
    const halfWidth = Math.tan(MathUtils.degToRad(horizontalFov) / 2)
    const framingAspect = Math.min(aspect, 1.95)
    this.camera.fov = MathUtils.radToDeg(
      2 * Math.atan(halfWidth / framingAspect),
    )
    // Shift the optical center down without pitching the camera up.
    this.camera.setViewOffset(aspect, 1, 0, 0.5 - screenY, aspect, 1)
  }

  update(target) {
    const { height, distance, targetOffset } = this.settings
    target.localToWorld(this.desiredPosition.set(0, height, distance))
    target.localToWorld(this.desiredFocus.copy(targetOffset))
    // A world-up lookAt flips at the poles. Follow the aircraft's local
    // up axis so the chase view remains continuous through an entire loop.
    target.getWorldQuaternion(this.orientation)
    this.camera.up.set(0, 1, 0).applyQuaternion(this.orientation)
    this.camera.position.copy(this.desiredPosition)
    this.camera.lookAt(this.desiredFocus)
  }
}
