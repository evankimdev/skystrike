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
  minSpeed: 145,
  maxSpeed: 410,
  gravity: 9.81,
  drag: 0.00034,
  acceleration: 65,
  deceleration: 40,
  boostCapacity: 8,
  rechargeRate: 0.5,
}

export class Flight {
  constructor(settings = flightSettings) {
    this.settings = settings
    this.speed = settings.cruiseSpeed
    this.fuel = settings.boostCapacity
    this.distance = 0
    this.pitchVelocity = 0
    this.yawVelocity = 0
    this.rollVelocity = 0
    this.ramps = { pitchVelocity: {}, yawVelocity: {}, rollVelocity: {} }
    this.boosting = false
    this.depleted = false
  }

  // Thrust balances quadratic drag at trim. Limit available net thrust
  // and braking, then project gravity onto the current flight path.
  force(speed, target, boosting, climb) {
    const s = this.settings
    const gain = boosting ? 0.85 : 0.22
    const thrust = s.drag * target * target + gain * (target - speed)
    const drag = s.drag * speed * speed
    const limit = speed < target ? s.acceleration : s.deceleration
    return limit * Math.tanh((thrust - drag) / limit) - s.gravity * climb
  }

  // Fourth-order integration of speed and distance, including split
  // frames when the afterburner runs out partway through a timestep.
  advance(seconds, boosting, climb) {
    const s = this.settings
    const target = s.cruiseSpeed * (boosting ? s.boostMultiplier : 1)
    const steps = Math.ceil(seconds * 120)
    const dt = seconds / steps
    for (let i = 0; i < steps; i++) {
      const v = this.speed
      const a = this.force(v, target, boosting, climb)
      const b = this.force(v + (dt * a) / 2, target, boosting, climb)
      const c = this.force(v + (dt * b) / 2, target, boosting, climb)
      const d = this.force(v + dt * c, target, boosting, climb)
      const next = v + (dt * (a + 2 * b + 2 * c + d)) / 6
      this.speed = MathUtils.clamp(next, s.minSpeed, s.maxSpeed)
      this.distance +=
        dt *
        (this.speed === next
          ? v + (dt * (a + b + c)) / 6
          : (v + this.speed) / 2)
    }
  }

  update(dt, held, climb = 0) {
    const s = this.settings
    if (!held) this.depleted = false
    const burn = held && !this.depleted ? Math.min(dt, this.fuel) : 0
    if (burn > 0) {
      this.advance(burn, true, climb)
      this.fuel -= burn
      if (this.fuel < 1e-9) {
        this.fuel = 0
        // Require release before reignition to prevent rapid on/off cycling.
        this.depleted = true
      }
    }
    this.boosting = burn > 0 && !this.depleted
    const coast = dt - burn
    if (coast > 0) {
      this.advance(coast, false, climb)
      this.fuel = Math.min(s.boostCapacity, this.fuel + coast * s.rechargeRate)
    }
  }
}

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
  const steps = Math.ceil(dt * 240)
  if (!steps) return
  const seconds = dt / steps
  const s = flight.settings
  const { pitch = 0, yaw = 0, roll = 0, boost = false } = controls
  const { position, quaternion } = aircraft
  for (let i = 0; i < steps; i++) {
    const before = flight.distance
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
    const angle = axis.set(x, y, z).length()
    if (angle) {
      halfTurn.setFromAxisAngle(axis.normalize(), MathUtils.degToRad(angle) / 2)
      quaternion.multiply(halfTurn)
    }
    forward.set(0, 0, -1).applyQuaternion(quaternion)
    flight.update(seconds, boost, forward.y)
    position.addScaledVector(forward, flight.distance - before)
    if (angle) quaternion.multiply(halfTurn).normalize()
    position.y = Math.max(position.y, floorAt(position.x, -position.z))
  }
}

export function flightInput() {
  const keys = new Set()
  window.addEventListener('keydown', (event) => {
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
