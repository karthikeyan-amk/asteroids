import { expect, it } from 'vitest'
import { Flight, REACH_X, SHIP_SPEED } from '../../src/game/flight'
import { VIEWS, flyTowards, nextView } from '../../src/game/ride'

const course = { duration: 60, gap: 1e9, speed: 27, saucers: false, bonus: 1, iron: 0, tank: 1e9 }
function fly(pointer: { x: number; y: number }, seconds: number, start = { x: 0, y: 0 }) {
  const f = new Flight(course, 1, false)
  Object.assign(f.ship, start)
  for (let i = 0; i < seconds * 60; i++) { f.controls.aim = flyTowards(pointer, f.ship); f.advance(1 / 60) }
  return f.ship
}

it('holds still while the pointer is in the middle, wherever the ship is', () => {
  const s = fly({ x: 0.02, y: -0.02 }, 2, { x: 4, y: -3 })
  expect(s.x).toBeCloseTo(4, 1)
  expect(s.y).toBeCloseTo(-3, 1)
})
it('flies towards the pointer, faster the further out it is', () => {
  const slow = fly({ x: 0.2, y: 0 }, 0.4), fast = fly({ x: 0.7, y: 0 }, 0.4)
  expect(slow.x).toBeGreaterThan(0.3)
  expect(fast.x).toBeGreaterThan(slow.x * 2)
  expect(fast.vx).toBeGreaterThan(SHIP_SPEED * 0.8)
  expect(fly({ x: 0, y: 0.4 }, 0.4).y).toBeGreaterThan(0.5)
})
it('stops at the edge of the way', () => {
  expect(fly({ x: 1, y: 0 }, 5).x).toBeCloseTo(REACH_X, 1)
})
it('goes round all the views', () => {
  let v = VIEWS[0] as (typeof VIEWS)[number]
  const seen = VIEWS.map(() => (v = nextView(v)))
  expect(new Set(seen).size).toBe(VIEWS.length)
  expect(v).toBe(VIEWS[0])
})
