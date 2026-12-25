/** How far to tilt for full speed, in radians: sideways, and up or down. */
const SIDE = 0.4
const LIFT = 0.4
/** After a flight starts, the player gets the phone comfortable for this long before it steers. */
const GRIP_S = 1.8
/** Later, a new way of holding it becomes straight ahead over about this long. */
const SETTLE_S = 5
const RAD = Math.PI / 180

interface Lean { side: number; lift: number }

/** How a phone is held, seen by the player. `angle` is how far the screen's picture is turned, in degrees. */
export function lean(beta: number, gamma: number, angle: number): Lean {
  const b = beta * RAD, g = gamma * RAD, a = angle * RAD
  // Which way is down, as the phone feels it, then as the screen shows it.
  const x = Math.cos(b) * Math.sin(g), y = -Math.sin(b), z = -Math.cos(b) * Math.cos(g)
  const right = x * Math.cos(a) - y * Math.sin(a), up = x * Math.sin(a) + y * Math.cos(a)
  return { side: Math.asin(Math.max(-1, Math.min(1, right))), lift: Math.atan2(-up, -z) }
}

/** The short way round from one angle to another. */
const turn = (n: number) => Math.atan2(Math.sin(n), Math.cos(n))
const clamp = (n: number) => Math.max(-0.92, Math.min(0.92, n))

/** Steering by tilting the phone. However the player holds it is straight ahead, lying low or upright. */
export class Tilt {
  private rest: Lean | null = null
  private now: Lean | null = null
  private angle = 0
  private grip = GRIP_S

  /** Whether the phone has told how it is held. Computers never do. A phone held still says nothing new, and that is fine. */
  get works() { return this.now !== null }

  read(beta: number, gamma: number, angle: number) {
    // Turning the picture round changes what straight ahead means.
    if (angle !== this.angle) this.rest = null
    this.angle = angle
    this.now = lean(beta, gamma, angle)
    this.rest ??= { ...this.now }
  }

  /** Learns afresh how the player holds the phone. */
  level() {
    this.rest = this.now && { ...this.now }
    this.grip = GRIP_S
  }

  /** Glides `pointer`, which runs from -1 to 1 across the window, to where the phone leans. */
  steer(pointer: { x: number; y: number }, dt: number) {
    if (!this.now || !this.rest) return
    const { rest, now } = this
    const k = 1 - Math.exp(-9 * dt)
    const lift = turn(now.lift - rest.lift)
    if (this.grip > 0) {
      this.grip -= dt
      const learn = 1 - Math.exp(-6 * dt)
      rest.side += turn(now.side - rest.side) * learn
      rest.lift += lift * learn
      // Until then the ship flies straight on.
      pointer.x -= pointer.x * k
      pointer.y -= pointer.y * k
      return
    }
    // Tilting past the top or bottom takes the middle along, so tilting back answers at once.
    const past = lift - Math.max(-LIFT, Math.min(LIFT, lift))
    rest.lift += past + (lift - past) * (1 - Math.exp(-dt / SETTLE_S))
    pointer.x += (clamp(turn(now.side - rest.side) / SIDE) - pointer.x) * k
    pointer.y += (clamp(turn(now.lift - rest.lift) / LIFT) - pointer.y) * k
  }
}
