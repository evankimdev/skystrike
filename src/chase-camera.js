import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'

// Model-local distances. The engine axis is at Y = -0.175, forward is -Z.
export const chaseSettings = {
  lagSeconds: 0.09,
  height: 10.1,
  distance: 36.2,
  targetOffset: new Vector3(0, 0, 0),
  horizontalFov: 39.9, // degrees
  screenY: 0.703, // fraction from the top
}

export class ChaseCamera {
  camera = new PerspectiveCamera(32, 1, 4, 42000)
  orientation = new Quaternion()
  previous = new Quaternion()
  current = new Quaternion()
  pivot = new Vector3()
  initialized = false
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

  update(target, dt) {
    const { height, distance, targetOffset, lagSeconds } = this.settings
    target.getWorldPosition(this.pivot)
    target.getWorldQuaternion(this.current)
    if (!this.initialized || dt === undefined || lagSeconds <= 0) {
      this.orientation.copy(this.current)
      this.initialized = true
    } else if (dt > 0) {
      // Exponential response with a moving target. Interpolate along the
      // previous-to-current arc so low FPS doesn't shorten the trailing angle.
      const t = dt / lagSeconds
      const alpha = -Math.expm1(-t)
      this.previous.slerp(this.current, 1 / alpha - 1 / t)
      this.orientation.slerp(this.previous, alpha)
    }
    this.previous.copy(this.current)
    // Follow translation immediately. Orbit and up share the smoothed frame,
    // keeping the same projected aim point even through the poles.
    this.camera.position
      .set(0, height, distance)
      .applyQuaternion(this.orientation)
      .add(this.pivot)
    this.desiredFocus
      .copy(targetOffset)
      .applyQuaternion(this.orientation)
      .add(this.pivot)
    this.camera.up.set(0, 1, 0).applyQuaternion(this.orientation)
    this.camera.lookAt(this.desiredFocus)
  }
}
