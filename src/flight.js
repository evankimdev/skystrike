import { verticalAcceleration } from './airspace.js'
import { MathUtils, Quaternion, Vector3 } from 'three'

// Speeds in m/s, acceleration in m/s². One fuel unit supplies a second of boost.
export const flightSettings = {
  // Angular limits in degrees/s, ramp rates in degrees/s².
  pitchRate: 35.75,
  pitchAcceleration: 100.75,
  pitchDeceleration: 126.75,
  yawRate: 25.2,
  yawAcceleration: 72,
  yawDeceleration: 90,
  rollRate: 88,
  rollAcceleration: 248,
  rollDeceleration: 312,
  cruiseSpeed: 235,
  boostMultiplier: 1.5,
  stallAngle: 24,
  reattachAngle: 17,
  separationDrag: 22,
  sideDamping: 1.85,
  liftSlope: 820, // acceleration per radian at cruise
  maxLift: 245,
  inducedDrag: 0.00018,
  stalledAuthority: 0.68,
  maxSpeed: 410,
  gravity: 9.81,
  drag: 0.00012,
  acceleration: 65,
  overspeedDrag: 0.28,
  boostCapacity: 8,
  rechargeRate: 0.5,
}

export class Flight {
  constructor(settings = flightSettings) {
    this.altitude = 0
    this.settings = settings
    this.speed = settings.cruiseSpeed
    this.fuel = settings.boostCapacity
    this.distance = 0
    this.velocity = new Vector3()
    this.initialized = false
    this.stalled = false
    this.alpha = 0
    this.authority = 1
    this.remainder = 0
    this.verticalSpeed = 0
    this.pitchVelocity = 0
    this.yawVelocity = 0
    this.rollVelocity = 0
    this.ramps = { pitchVelocity: {}, yawVelocity: {}, rollVelocity: {} }
    this.boosting = false
    this.depleted = false
  }

  // Initialise once along the spawn heading. Subsequent rotations never
  // overwrite momentum. The identity default also permits level bench tests.
  update(dt, held, orientation = identity) {
    const s = this.settings
    forward.set(0, 0, -1).applyQuaternion(orientation)
    right.set(1, 0, 0).applyQuaternion(orientation)
    up.set(0, 1, 0).applyQuaternion(orientation)
    if (!this.initialized) {
      this.velocity.copy(forward).multiplyScalar(this.speed)
      this.initialized = true
    }
    if (!held) this.depleted = false
    const burn = held && !this.depleted ? Math.min(dt, this.fuel) : 0
    if (burn > 0) {
      this.advance(burn, true)
      this.fuel -= burn
      if (this.fuel < 1e-9) {
        this.fuel = 0
        this.depleted = true
      }
    }
    this.boosting = burn > 0 && !this.depleted
    if (dt > burn) {
      this.advance(dt - burn, false)
      this.fuel = Math.min(
        s.boostCapacity,
        this.fuel + (dt - burn) * s.rechargeRate,
      )
    }
  }

  advance(duration, boost) {
    const count = Math.ceil(duration * 240),
      dt = duration / count
    for (let i = 0; i < count; i++) {
      const v = this.velocity
      // Midpoint integration keeps lift perpendicular to travel without
      // adding artificial energy on long turns.
      this.forces(v, boost)
      midpoint.copy(v).addScaledVector(accel, dt / 2)
      this.forces(midpoint, boost)
      v.addScaledVector(accel, dt).clampLength(0, this.settings.maxSpeed)
      this.speed = v.length()
      this.distance += midpoint.length() * dt
      this.verticalSpeed = v.y
      const angle = Math.abs(this.alpha)
      const s = this.settings
      this.stalled = angle >= (this.stalled ? s.reattachAngle : s.stallAngle)
      const target = MathUtils.lerp(
        1,
        s.stalledAuthority,
        MathUtils.smoothstep(angle, s.stallAngle - 1, s.stallAngle + 4),
      )
      this.authority += (target - this.authority) * -Math.expm1(-dt * 9)
    }
  }

  forces(v, boost) {
    const s = this.settings,
      speed = v.length()
    const along = forward.dot(v),
      normal = -up.dot(v)
    // Ignore sideslip in the wing section. At negligible flow there is
    // no well-defined incidence, so keep the last stable reading.
    const alpha =
      Math.hypot(normal, along) < 0.1
        ? MathUtils.degToRad(this.alpha)
        : Math.atan2(normal, along)
    this.alpha = MathUtils.radToDeg(alpha)
    const separation = MathUtils.smoothstep(
      Math.abs(this.alpha),
      s.stallAngle - 1,
      s.stallAngle + 9,
    )
    const q = (speed / s.cruiseSpeed) ** 2
    const trim = s.gravity * Math.min(q, 1) * Math.hypot(forward.x, forward.z)
    const lift =
      MathUtils.clamp(
        trim +
          s.liftSlope *
            q *
            Math.sin(alpha) *
            (0.42 + 0.58 * MathUtils.smoothstep(Math.abs(this.alpha), 3, 9)),
        -s.maxLift,
        s.maxLift,
      ) *
      (1 - 0.88 * separation)
    // Right cross travel points toward the wing's lifting side. The fin
    // resists lateral slip. Drag dissipates energy even in reverse flow.
    flow.copy(v).normalize()
    liftAxis.crossVectors(right, flow)
    const slip = right.dot(v)
    const extra = Math.max(0, speed - s.cruiseSpeed)
    const drag =
      s.drag * speed * speed +
      s.overspeedDrag * extra +
      s.inducedDrag * (lift - trim) ** 2 +
      q * separation * s.separationDrag
    const target = s.cruiseSpeed * s.boostMultiplier
    const cruiseThrust = s.drag * s.cruiseSpeed ** 2
    const boostTrim =
      s.drag * target ** 2 + s.overspeedDrag * (target - s.cruiseSpeed)
    const thrust = boost
      ? MathUtils.clamp(
          boostTrim + 0.82 * (target - speed),
          cruiseThrust,
          cruiseThrust + s.acceleration,
        )
      : cruiseThrust + MathUtils.clamp((s.cruiseSpeed - speed) * 0.13, 0, 1.6)
    accel
      .copy(forward)
      .multiplyScalar(thrust)
      .addScaledVector(flow, -drag)
      .addScaledVector(liftAxis, lift)
      .addScaledVector(
        right,
        -s.sideDamping * slip * Math.min(1, speed / s.cruiseSpeed),
      )
    // The fin redirects most lateral momentum instead of dissipating it.
    accel.addScaledVector(
      flow,
      (0.84 * s.sideDamping * slip * slip) / Math.max(speed, s.cruiseSpeed),
    )
    accel.y = verticalAcceleration(this.altitude, v.y, accel.y - s.gravity)
  }
}

const identity = new Quaternion()
const right = new Vector3(),
  up = new Vector3(),
  flow = new Vector3(),
  liftAxis = new Vector3()
const accel = new Vector3(),
  midpoint = new Vector3(),
  previous = new Vector3()
const vertical = new Vector3(0, 1, 0),
  turn = new Quaternion()
const forward = new Vector3()
const axis = new Vector3()
const halfTurn = new Quaternion()

// Integrate a smoothstep rate curve analytically. Peak slope equals the
// configured acceleration. Reversals brake to rest before changing sign.
function rotate(flight, key, input, limit, acceleration, braking, dt) {
  const ramp = flight.ramps[key]
  const initial = flight[key]
  const target = initial * input < 0 ? 0 : input * limit
  if (ramp.target !== target) {
    ramp.start = initial
    ramp.target = target
    ramp.time = 0
    ramp.duration =
      (1.5 * Math.abs(target - initial)) /
      (target === 0 ? braking : acceleration)
  }
  if (ramp.time >= ramp.duration) return target * dt
  const span = Math.min(dt, ramp.duration - ramp.time)
  const a = ramp.time / ramp.duration
  ramp.time += span
  const b = ramp.time / ramp.duration
  const delta = target - ramp.start
  flight[key] = b >= 1 ? target : ramp.start + delta * b * b * (3 - 2 * b)
  const angle =
    ramp.start * span + delta * ramp.duration * (integral(b) - integral(a))
  return (
    angle +
    (dt > span
      ? rotate(flight, key, input, limit, acceleration, braking, dt - span)
      : 0)
  )
}
const integral = (t) => t * t * t * (1 - 0.5 * t)

// A single local rotation vector avoids imposing an order on simultaneous axes.
// Two half turns give a midpoint heading for forward travel and clearance checks.
export function fly(aircraft, flight, dt, controls, floorAt) {
  // Accumulate fractional ticks so threshold crossings and control ramps
  // run on the same timeline at different render rates.
  const seconds = 1 / 240
  flight.remainder += dt
  const steps = Math.floor(flight.remainder * 240 + 1e-9)
  if (!steps) return
  flight.remainder -= steps * seconds
  const s = flight.settings
  const { pitch = 0, yaw = 0, roll = 0, boost = false } = controls
  const { position, quaternion } = aircraft
  if (!flight.initialized) flight.update(0, boost, quaternion)
  const startHeight = position.y
  for (let i = 0; i < steps; i++) {
    previous.copy(flight.velocity)
    const x = rotate(
      flight,
      'pitchVelocity',
      pitch,
      s.pitchRate,
      s.pitchAcceleration,
      s.pitchDeceleration,
      seconds,
    )
    const y = rotate(
      flight,
      'yawVelocity',
      yaw,
      s.yawRate,
      s.yawAcceleration,
      s.yawDeceleration,
      seconds,
    )
    const z = rotate(
      flight,
      'rollVelocity',
      roll,
      s.rollRate,
      s.rollAcceleration,
      s.rollDeceleration,
      seconds,
    )
    const angle = axis.set(x, y, z).length() * flight.authority
    if (angle) {
      halfTurn.setFromAxisAngle(axis.normalize(), MathUtils.degToRad(angle) / 2)
      quaternion.multiply(halfTurn)
    }
    flight.altitude = position.y
    flight.update(seconds, boost, quaternion)
    position
      .addScaledVector(previous, seconds / 2)
      .addScaledVector(flight.velocity, seconds / 2)
    // Coordinate the nose with the banked trim lift, leaving bank and
    // pitch untouched. Fade coordination in separated or vertical flow.
    const bankRate =
      ((right.y * s.gravity * Math.min(1, flight.speed / s.cruiseSpeed)) /
        Math.max(s.cruiseSpeed, flight.speed)) *
      Math.hypot(forward.x, forward.z) *
      (1 - MathUtils.smoothstep(Math.abs(flight.alpha), 12, s.stallAngle))
    if (Math.abs(bankRate) > 1e-10)
      quaternion
        .premultiply(turn.setFromAxisAngle(vertical, bankRate * seconds))
        .normalize()
    if (angle) quaternion.multiply(halfTurn).normalize()
    const floor = floorAt(position.x, -position.z)
    if (position.y < floor) {
      position.y = floor
      flight.velocity.y = Math.max(0, flight.velocity.y)
      flight.speed = flight.velocity.length()
    }
  }
  flight.verticalSpeed = (position.y - startHeight) / (steps * seconds)
}

export function flightInput() {
  const keys = new Set()
  window.addEventListener('keydown', (event) => {
    if (document.body.classList.contains('briefing')) return
    if (
      [
        'KeyW',
        'KeyS',
        'KeyA',
        'KeyD',
        'KeyQ',
        'KeyE',
        'ShiftLeft',
        'ShiftRight',
      ].includes(event.code)
    )
      keys.add(event.code)
  })
  window.addEventListener('keyup', (event) => keys.delete(event.code))
  window.addEventListener('blur', () => keys.clear())
  document.addEventListener('visibilitychange', () => keys.clear())
  return {
    get pitch() {
      return Number(keys.has('KeyS')) - Number(keys.has('KeyW'))
    },
    get yaw() {
      return Number(keys.has('KeyA')) - Number(keys.has('KeyD'))
    },
    get roll() {
      return Number(keys.has('KeyQ')) - Number(keys.has('KeyE'))
    },
    get boost() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight')
    },
  }
}
