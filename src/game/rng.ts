/** A small seeded generator, so a seed always gives the same map or flight. */
export class Rng {
  private s: number
  constructor(seed: number) { this.s = seed >>> 0 }

  /** The next number in [0, 1). */
  unit(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0
    let t = this.s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  span(lo: number, hi: number): number { return lo + (hi - lo) * this.unit() }
  int(n: number): number { return Math.floor(this.unit() * n) }
}

/** Mixes several numbers into one seed. */
export function mix(...parts: number[]): number {
  let h = 0x811c9dc5
  for (const p of parts) {
    h = Math.imul(h ^ (p >>> 0), 0x01000193)
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
    h ^= h >>> 12
  }
  return h >>> 0
}
