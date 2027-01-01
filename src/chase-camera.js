import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'

// Model-local distances. The engine axis is at Y = -0.175, forward is -Z.
export const chaseSettings = {
  lagSeconds: 0.22,
  boomSeconds: 0.075,
  response: 9,
  height: 10.1,
  distance: 36.2,
  targetOffset: new Vector3(0, 0, 0),
  imageScale: 0.85,
  horizontalFov: 39.9, // degrees
  screenY: 0.703, // fraction from the top
}

export class ChaseCamera {
  camera = new PerspectiveCamera(32, 1, 4, 42000)
  orientation = new Quaternion()
  viewBoom = new Quaternion()
  viewUp = new Quaternion()
  previous = new Quaternion()
  boom = new Quaternion()
  priorFrame = new Quaternion()
  maneuver = 0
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
    const halfWidth =
      Math.tan(MathUtils.degToRad(horizontalFov) / 2) / this.settings.imageScale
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
    this.priorFrame.copy(this.orientation)
    if (!this.initialized || dt === undefined || lagSeconds <= 0) {
      this.boom.copy(this.current)
      this.maneuver = 0
      this.orientation.copy(this.current)
      this.initialized = true
    } else if (dt > 0) {
      follow(this.orientation, this.previous, this.current, dt, lagSeconds)
      follow(
        this.boom,
        this.priorFrame,
        this.orientation,
        dt,
        this.settings.boomSeconds,
      )
      // Give the lower wing and tail extra screen room during combined turns.
      const turn = MathUtils.smoothstep(
        this.current.angleTo(this.boom),
        0,
        0.48,
      )
      this.maneuver +=
        (turn - this.maneuver) * -Math.expm1(-dt * this.settings.response)
    }
    this.previous.copy(this.current)
    amplify(this.viewBoom, this.current, this.boom)
    amplify(this.viewUp, this.current, this.orientation)
    // Filter the boom in pivot-relative space. Speed changes cannot drag the
    // camera away from the aircraft or push it through the terrain.
    this.camera.position
      .set(0, height, distance)
      .multiplyScalar(1 + 0.065 * this.maneuver)
      .applyQuaternion(this.viewBoom)
      .add(this.pivot)
    this.camera.up.set(0, 1, 0).applyQuaternion(this.viewUp)
    this.desiredFocus
      .copy(targetOffset)
      .applyQuaternion(this.viewUp)
      .add(this.pivot)
      .addScaledVector(this.camera.up, -1.15 * this.maneuver)
    this.camera.lookAt(this.desiredFocus)
  }
}

// Exponential response to a moving quaternion target, accounting for the
// arc traversed during this frame rather than sampling only the end point.
function follow(out, previous, current, dt, seconds) {
  if (seconds <= 0) return out.copy(current)
  const t = dt / seconds
  const alpha = -Math.expm1(-t)
  previous.slerp(current, 1 / alpha - 1 / t)
  out.slerp(previous, alpha)
}

// Restore the old visual turn angles without changing either filter's timing.
// Relative rotations are small, so scale the local half-angle vector.
function amplify(out, current, filtered) {
  out.copy(current).invert().multiply(filtered)
  const sign = out.w < 0 ? -1 : 1
  out
    .set(
      (out.x * sign) / 0.65,
      (out.y * sign) / 0.6,
      (out.z * sign) / 0.8,
      Math.abs(out.w),
    )
    .normalize()
  out.premultiply(current)
}
