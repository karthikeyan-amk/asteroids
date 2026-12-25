import { REACH_X, REACH_Y, SHIP_SPEED } from './flight'

/** Where the player watches a flight from. In all but `chase` the camera moves with the ship. */
export const VIEWS = ['cockpit', 'chase', 'ride'] as const
export type View = (typeof VIEWS)[number]
export const nextView = (v: View): View => VIEWS[(VIEWS.indexOf(v) + 1) % VIEWS.length]
export const rides = (v: View) => v !== 'chase'

/** Around the middle of the screen the ship holds still; this far out it flies at full speed. */
const STILL = 0.05
const FULL = 0.62
/** How quickly the ship closes on its aim; see `steer` in flight.ts. */
const CLOSING = 9

const clamp1 = (n: number) => Math.max(-1, Math.min(1, n))

/**
 * Steering from on board: the ship flies towards the pointer for as long as it is off centre.
 * `pointer` runs from -1 to 1 across the screen. Returns an aim for the ship's controls.
 */
export function flyTowards(pointer: { x: number; y: number }, ship: { x: number; y: number }): { x: number; y: number } {
  const far = Math.hypot(pointer.x, pointer.y)
  const speed = SHIP_SPEED * 1.1 * Math.min(1, Math.max(0, far - STILL) / (FULL - STILL))
  const k = far > 0 ? speed / CLOSING / far : 0
  return { x: clamp1((ship.x + pointer.x * k) / REACH_X), y: clamp1((ship.y + pointer.y * k) / REACH_Y) }
}
