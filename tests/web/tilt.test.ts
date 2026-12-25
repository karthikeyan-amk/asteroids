import { describe, expect, it } from 'vitest'
import { Tilt } from '../../src/game/tilt'

/** Holds the phone one way for some seconds. */
function hold(t: Tilt, p: { x: number; y: number }, how: [number, number], seconds: number, angle = 0) {
  for (let i = 0; i < seconds * 60; i++) { t.read(...how, angle); t.steer(p, 1 / 60) }
}

/** Starts held one way, then tilts, and says where the crosshair ends up. */
function tilted(from: [number, number], to: [number, number], angle = 0) {
  const t = new Tilt(), p = { x: 0, y: 0 }
  hold(t, p, from, 2, angle)
  hold(t, p, to, 0.6, angle)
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
  it('aims straight ahead when it is picked up from low to upright after the start', () => {
    const t = new Tilt(), p = { x: 0, y: 0 }
    hold(t, p, [15, 0], 0.3)
    hold(t, p, [85, 0], 1.7)
    expect(Math.abs(p.y)).toBeLessThan(0.05)
  })
  it('comes back to the middle when the player changes how they hold it during a flight', () => {
    const t = new Tilt(), p = { x: 0, y: 0 }
    hold(t, p, [30, 0], 2)
    hold(t, p, [85, 0], 0.5)
    expect(p.y).toBeGreaterThan(0.7)
    hold(t, p, [85, 0], 14)
    expect(Math.abs(p.y)).toBeLessThan(0.1)
  })
  it('answers at once when tilted back from too far', () => {
    const t = new Tilt(), p = { x: 0, y: 0 }
    hold(t, p, [30, 0], 2)
    hold(t, p, [85, 0], 1)
    hold(t, p, [60, 0], 0.5)
    expect(p.y).toBeLessThan(0.1)
  })
  it('keeps level as straight ahead sideways, however long it leans', () => {
    const t = new Tilt(), p = { x: 0, y: 0 }
    hold(t, p, [45, 0], 2)
    hold(t, p, [45, 40], 10)
    hold(t, p, [45, 0], 1)
    expect(Math.abs(p.x)).toBeLessThan(0.05)
  })
  it('leaves the pointer to a finger until the phone tells how it is held', () => {
    const t = new Tilt(), p = { x: 0.5, y: 0 }
    t.steer(p, 1 / 60)
    expect(t.works).toBe(false)
    expect(p.x).toBe(0.5)
  })
  it('keeps steering when a phone held still sends nothing new', () => {
    const t = new Tilt(), p = { x: 0, y: 0 }
    t.read(45, 0, 0)
    for (let i = 0; i < 150; i++) t.steer(p, 1 / 60)
    t.read(45, 25, 0)
    for (let i = 0; i < 180; i++) t.steer(p, 1 / 60)
    expect(p.x).toBeGreaterThan(0.6)
  })
})
