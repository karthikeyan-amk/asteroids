/** How far to tilt for full speed, in radians: sideways, and up or down. */
const SIDE = 0.4
const LIFT = 0.32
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

const clamp = (n: number) => Math.max(-0.92, Math.min(0.92, n))

/** Steering by tilting the phone. However it is held when a flight starts counts as straight ahead. */
export class Tilt {
  private rest: Lean | null = null
  private now: Lean | null = null
  private angle = 0
  private age = Infinity

  /** Whether the phone is telling how it is held. Many tablets and all computers never do. */
  get works() { return this.age < 1 }

  read(beta: number, gamma: number, angle: number) {
    // Turning the picture round changes what straight ahead means.
    if (angle !== this.angle) this.rest = null
    this.angle = angle
    this.now = lean(beta, gamma, angle)
    this.rest ??= this.now
    this.age = 0
  }

  level() { this.rest = this.now }

  /** Glides `pointer`, which runs from -1 to 1 across the window, to where the phone leans. */
  steer(pointer: { x: number; y: number }, dt: number) {
    this.age += dt
    if (!this.now || !this.rest || !this.works) return
    const turn = (n: number) => Math.atan2(Math.sin(n), Math.cos(n))
    const k = 1 - Math.exp(-9 * dt)
    pointer.x += (clamp(turn(this.now.side - this.rest.side) / SIDE) - pointer.x) * k
    pointer.y += (clamp(turn(this.now.lift - this.rest.lift) / LIFT) - pointer.y) * k
  }
}
