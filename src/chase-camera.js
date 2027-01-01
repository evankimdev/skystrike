import { MathUtils, PerspectiveCamera, Vector3 } from 'three'

// Model-local distances. The engine axis is at Y = -0.175, forward is -Z.
export const chaseSettings = {
  height: 1.45,
  distance: 37.9,
  targetOffset: new Vector3(0, 0.86, -3),
  horizontalFov: 44, // degrees
  screenY: 0.7, // fraction from the top
}

export class ChaseCamera {
  camera = new PerspectiveCamera(32, 1, 0.1, 1000)
  desiredPosition = new Vector3()
  desiredFocus = new Vector3()

  constructor(settings = chaseSettings) {
    this.settings = settings
    this.resize(1)
  }

  resize(aspect) {
    const { horizontalFov, screenY } = this.settings
    // Keep the same horizontal coverage as the viewport changes shape.
    const halfWidth = Math.tan(MathUtils.degToRad(horizontalFov) / 2)
    this.camera.fov = MathUtils.radToDeg(2 * Math.atan(halfWidth / aspect))
    // Shift the optical center down without pitching the camera up.
    this.camera.setViewOffset(aspect, 1, 0, 0.5 - screenY, aspect, 1)
  }

  update(target) {
    const { height, distance, targetOffset } = this.settings
    target.localToWorld(this.desiredPosition.set(0, height, distance))
    target.localToWorld(this.desiredFocus.copy(targetOffset))
    // Future tracking can damp the camera toward these world-space targets.
    this.camera.position.copy(this.desiredPosition)
    this.camera.lookAt(this.desiredFocus)
  }
}
