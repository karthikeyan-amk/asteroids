import { describe, expect, it } from 'vitest'
import { Tilt } from '../../src/game/tilt'

/** Starts held one way, then tilts, and says where the crosshair ends up. */
function tilted(from: [number, number], to: [number, number], angle = 0) {
  const t = new Tilt(), p = { x: 0, y: 0 }
  t.read(...from, angle)
  t.read(...to, angle)
  for (let i = 0; i < 60; i++) t.steer(p, 1 / 60)
  return p
}

describe('steering by tilting', () => {
  it('holds still however the phone was held at the start', () => {
    for (const hold of [[45, 0], [10, 5], [70, -10]] as [number, number][]) {
      const p = tilted(hold, hold)
      expect(Math.hypot(p.x, p.y)).toBeLessThan(1e-6)
    }
  })
  it('goes right when the right side drops, upright', () => {
    const p = tilted([40, 0], [40, 15])
    expect(p.x).toBeGreaterThan(0.2)
  })
  it('goes up when the top comes towards the player, and down when it goes away', () => {
    expect(tilted([40, 0], [52, 0]).y).toBeGreaterThan(0.4)
    expect(tilted([40, 0], [28, 0]).y).toBeLessThan(-0.4)
  })
  it('works sideways, turned either way', () => {
    // Turned left, the phone's top points left, so its own lengthwise tilt steers sideways.
    expect(tilted([0, -40], [15, -40], 90).x).toBeGreaterThan(0.2)
    expect(tilted([0, -40], [0, -52], 90).y).toBeGreaterThan(0.4)
    expect(tilted([0, 40], [-15, 40], 270).x).toBeGreaterThan(0.2)
    expect(tilted([0, 40], [0, 52], 270).y).toBeGreaterThan(0.4)
  })
  it('never leaves the screen', () => {
    const p = tilted([40, 0], [85, 60])
    expect(Math.abs(p.x)).toBeLessThanOrEqual(0.92)
    expect(Math.abs(p.y)).toBeLessThanOrEqual(0.92)
  })
  it('knows when the phone has stopped telling', () => {
    const t = new Tilt(), p = { x: 0, y: 0 }
    expect(t.works).toBe(false)
    t.read(40, 0, 0)
    expect(t.works).toBe(true)
    for (let i = 0; i < 70; i++) t.steer(p, 1 / 60)
    expect(t.works).toBe(false)
    // Then a finger can take over.
    p.x = 0.5
    t.steer(p, 1 / 60)
    expect(p.x).toBe(0.5)
  })
})
