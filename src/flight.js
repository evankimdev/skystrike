import { MathUtils, Vector3 } from 'three'

// Speeds in m/s, acceleration in m/s². One fuel unit supplies a second of boost.
export const flightSettings = {
  pitchRate: 60, // degrees per second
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

// Short midpoint steps follow the arc even during acceleration and check
// clearance at intervals of at most 3.55 m at the default maximum speed.
export function fly(aircraft, flight, dt, controls, floorAt) {
  const steps = Math.ceil(dt * 120)
  if (!steps) return
  const seconds = dt / steps
  const halfAngle =
    (MathUtils.degToRad(flight.settings.pitchRate) * controls.pitch * seconds) /
    2
  for (let i = 0; i < steps; i++) {
    const before = flight.distance
    flight.update(seconds, controls.boost)
    if (halfAngle) aircraft.rotateX(halfAngle)
    forward.set(0, 0, -1).applyQuaternion(aircraft.quaternion)
    const position = aircraft.position
    position.addScaledVector(forward, flight.distance - before)
    if (halfAngle) aircraft.rotateX(halfAngle)
    position.y = Math.max(position.y, floorAt(-position.z))
  }
}

export function flightInput() {
  const keys = new Set()
  window.addEventListener('keydown', (event) => {
    if (['KeyW', 'KeyS', 'ShiftLeft', 'ShiftRight'].includes(event.code))
      keys.add(event.code)
  })
  window.addEventListener('keyup', (event) => keys.delete(event.code))
  window.addEventListener('blur', () => keys.clear())
  document.addEventListener('visibilitychange', () => keys.clear())
  return {
    get pitch() {
      return Number(keys.has('KeyS')) - Number(keys.has('KeyW'))
    },
    get boost() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight')
    },
  }
}
