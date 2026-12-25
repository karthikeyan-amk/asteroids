/** How far the crosshair moves for each step of the finger, so a thumb reaches the whole screen. */
const REACH = 1.7
/** The crosshair stays this far inside the edges. */
const EDGE = 0.92
/** How quickly the crosshair returns to the middle once the finger lifts. */
const BACK = 5

const clamp = (n: number) => Math.max(-EDGE, Math.min(EDGE, n))

/**
 * Steering by touch. The crosshair moves as the finger does, from wherever it was, so the finger never covers it.
 * Only the first finger steers. Others can press buttons.
 */
export class Drag {
  private finger: number | null = null
  private x = 0
  private y = 0

  get held() { return this.finger !== null }

  /** Returns whether this finger now steers. */
  start(id: number, x: number, y: number): boolean {
    if (this.finger !== null) return false
    this.finger = id
    this.x = x
    this.y = y
    return true
  }

  /** Moves `pointer`, which runs from -1 to 1 across a window of `w` by `h` pixels. */
  move(id: number, x: number, y: number, w: number, h: number, pointer: { x: number; y: number }) {
    if (id !== this.finger) return
    pointer.x = clamp(pointer.x + (x - this.x) / w * 2 * REACH)
    pointer.y = clamp(pointer.y - (y - this.y) / h * 2 * REACH)
    this.x = x
    this.y = y
  }

  /** Returns whether the finger that lifted was the one steering. */
  end(id: number): boolean {
    if (id !== this.finger) return false
    this.finger = null
    return true
  }

  drop() { this.finger = null }

  /** Lets the crosshair glide back to the middle, which holds the ship still on board. */
  settle(pointer: { x: number; y: number }, dt: number) {
    if (this.held) return
    const k = Math.exp(-BACK * dt)
    pointer.x *= k
    pointer.y *= k
  }
}
