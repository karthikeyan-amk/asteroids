import { describe, expect, it } from 'vitest'
import { Drag } from '../../src/game/drag'

describe('steering by touch', () => {
  it('does not move the crosshair when the finger lands', () => {
    const d = new Drag(), p = { x: 0.2, y: -0.1 }
    d.start(1, 700, 300)
    d.move(1, 700, 300, 800, 400, p)
    expect(p).toEqual({ x: 0.2, y: -0.1 })
  })
  it('moves the crosshair the way the finger goes', () => {
    const d = new Drag(), p = { x: 0, y: 0 }
    d.start(1, 100, 300)
    d.move(1, 140, 280, 800, 400, p)
    expect(p.x).toBeGreaterThan(0.1)
    expect(p.y).toBeGreaterThan(0.1)
  })
  it('reaches the edges and stops there', () => {
    const d = new Drag(), p = { x: 0, y: 0 }
    d.start(1, 0, 0)
    d.move(1, 800, 400, 800, 400, p)
    expect(p.x).toBeLessThan(1)
    expect(p.x).toBeGreaterThan(0.9)
    expect(p.y).toBeCloseTo(-p.x)
  })
  it('ignores a second finger', () => {
    const d = new Drag(), p = { x: 0, y: 0 }
    expect(d.start(1, 100, 100)).toBe(true)
    expect(d.start(2, 500, 100)).toBe(false)
    d.move(2, 600, 100, 800, 400, p)
    expect(p.x).toBe(0)
    expect(d.end(2)).toBe(false)
    expect(d.held).toBe(true)
    expect(d.end(1)).toBe(true)
  })
  it('glides back to the middle only after the finger lifts', () => {
    const d = new Drag(), p = { x: 0.8, y: 0.4 }
    d.start(1, 0, 0)
    d.settle(p, 0.1)
    expect(p.x).toBe(0.8)
    d.end(1)
    d.settle(p, 0.1)
    expect(p.x).toBeGreaterThan(0.3)
    expect(p.x).toBeLessThan(0.7)
    for (let i = 0; i < 20; i++) d.settle(p, 0.1)
    expect(Math.hypot(p.x, p.y)).toBeLessThan(0.01)
  })
})
