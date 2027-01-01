import { MathUtils, Quaternion, Vector3 } from 'three'

// Speeds in m/s, acceleration in m/s². One fuel unit supplies a second of boost.
export const flightSettings = {
  // Angular limits in degrees/s, ramp rates in degrees/s².
  pitchRate: 55,
  pitchAcceleration: 185,
  pitchDeceleration: 235,
  yawRate: 42,
  yawAcceleration: 145,
  yawDeceleration: 195,
  cruiseSpeed: 235,
  maxBoostSpeed: 425,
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
    this.boosting = false
    this.depleted = false
  }

  // Integrate the ramp and any remaining constant-speed time separately.
  advance(seconds, target, rate) {
    const change = target - this.speed
    const ramp = Math.min(seconds, Math.abs(change) / rate)
    const next = this.speed + Math.sign(change) * ramp * rate
    this.distance +=
      (this.speed + next) * 0.5 * ramp + target * (seconds - ramp)
    this.speed = next
  }

  update(dt, held) {
    const s = this.settings
    if (!held) this.depleted = false
    const burn = held && !this.depleted ? Math.min(dt, this.fuel) : 0
    if (burn > 0) {
      this.advance(burn, s.maxBoostSpeed, s.acceleration)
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
      this.advance(coast, s.cruiseSpeed, s.deceleration)
      this.fuel = Math.min(s.boostCapacity, this.fuel + coast * s.rechargeRate)
    }
  }
}

const forward = new Vector3()
const axis = new Vector3()
const halfTurn = new Quaternion()

// Return integrated degrees, splitting the ramp exactly at the rate limit.
// A reversal brakes to zero first, then accelerates in the other direction.
function rotate(flight, key, input, limit, acceleration, braking, dt) {
  const initial = flight[key]
  let rate = initial
  let angle = 0
  if (rate * input < 0) {
    const stop = Math.abs(rate) / braking
    if (stop < dt) {
      angle = (rate * stop) / 2
      dt -= stop
      rate = 0
    } else input = 0
  }
  const target = input * limit
  const slope = input ? acceleration : braking
  const ramp = Math.min(dt, Math.abs(target - rate) / slope)
  const next =
    ramp < dt ? target : rate + Math.sign(target - rate) * slope * ramp
  flight[key] = next
  return angle + (ramp * (rate + next)) / 2 + (dt - ramp) * target
}

// A single local rotation vector avoids imposing an order on simultaneous axes.
// Two half turns give a midpoint heading for forward travel and clearance checks.
export function fly(aircraft, flight, dt, controls, floorAt) {
  const steps = Math.ceil(dt * 240)
  if (!steps) return
  const seconds = dt / steps
  const s = flight.settings
  const { pitch = 0, yaw = 0, boost = false } = controls
  const { position, quaternion } = aircraft
  for (let i = 0; i < steps; i++) {
    const before = flight.distance
    flight.update(seconds, boost)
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
    const angle = axis.set(x, y, 0).length()
    if (angle) {
      halfTurn.setFromAxisAngle(axis.normalize(), MathUtils.degToRad(angle) / 2)
      quaternion.multiply(halfTurn)
    }
    forward.set(0, 0, -1).applyQuaternion(quaternion)
    position.addScaledVector(forward, flight.distance - before)
    if (angle) quaternion.multiply(halfTurn).normalize()
    position.y = Math.max(position.y, floorAt(position.x, -position.z))
  }
}

export function flightInput() {
  const keys = new Set()
  window.addEventListener('keydown', (event) => {
    if (
      ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft', 'ShiftRight'].includes(
        event.code,
      )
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
    get boost() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight')
    },
  }
}
