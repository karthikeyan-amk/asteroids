import { describe, expect, it } from 'vitest'
import { FAR, Flight, HULL, REACH_X, REACH_Y, STEP, sweep, type Size } from '../../src/game/flight'
import { courseTo, type Course } from '../../src/game/map'
import { autopilot } from '../../src/game/pilot'

const quiet: Course = { duration: 60, gap: 1e9, speed: 27, saucers: false, bonus: 1, iron: 0, tank: 1e9 }
/** A flight with nothing in it except what a test adds. */
function empty(over: Partial<Course> = {}, auto = false) {
  const f = new Flight({ ...quiet, ...over }, 1, auto)
  ;(f as unknown as { nextRock: number }).nextRock = 1e9
  f.safe = 0
  return f
}
function run(f: Flight, seconds: number) { for (let i = 0; i < seconds / STEP; i++) f.step() }
function still(f: Flight, z: number, size: Size, x = 0) {
  const r = f.addRock({ x, y: 0, z }, size, 0)
  r.vel = { x: 0, y: 0, z: 0 }
  return r
}

/** Looks from the pilot's seat at a rock. */
function lookAt(f: Flight, p: { x: number; y: number; z: number }, offX = 0) {
  const from = { x: f.ship.x, y: f.ship.y + 0.3, z: 0 }
  f.controls.sight = { from, dir: { x: p.x + offX - from.x, y: p.y - from.y, z: p.z - from.z } }
}

describe('aiming', () => {
  it('hits the rock under the pointer, wherever it is and however it moves', () => {
    for (const size of ['large', 'medium', 'small'] as const) for (let seed = 0; seed < 60; seed++) {
      const f = new Flight(quiet, seed, false)
      ;(f as unknown as { nextRock: number }).nextRock = 1e9
      const r = f.addRock({ x: (seed % 7 - 3) * 3, y: (seed % 5 - 2) * 2, z: 25 + (seed % 8) * 12 }, size, 1)
      const hp = r.hp
      lookAt(f, r.pos)
      f.pressFire(true); f.pressFire(false)
      run(f, 1.1)
      expect(r.hp, `${size}, seed ${seed}`).toBeLessThan(hp)
    }
  })
  it('helps with a near miss, but not with a wide one', () => {
    for (const [off, hit] of [[1.3, true], [5, false]] as const) {
      const f = empty(), r = still(f, 60, 'small', 4)
      lookAt(f, r.pos, off)
      f.pressFire(true); f.pressFire(false)
      run(f, 1)
      expect(r.hp === 0).toBe(hit)
    }
  })
  it('goes for the nearer of two rocks in line', () => {
    const f = empty(), far = still(f, 90, 'large'), near = still(f, 40, 'small')
    lookAt(f, near.pos)
    f.step()
    expect(f.locked).toBe(near)
    expect(far.hp).toBe(3)
  })
  it('cannot win a flight by shooting well from one spot', () => {
    for (let seed = 0; seed < 12; seed++) {
      const f = new Flight(courseTo({ depth: 2, route: 'steady' }), seed, true)
      while (f.phase === 'flying') {
        const r = f.rocks.filter(o => !o.iron && o.pos.z > 3).sort((a, b) => a.pos.z - b.pos.z)[0]
        if (r) lookAt(f, r.pos)
        f.step()
      }
      expect(f.phase).toBe('lost')
    }
  }, 60_000)
})

describe('a flight', () => {
  it('always ends, whatever the player does', () => {
    for (let seed = 0; seed < 12; seed++) {
      const course = courseTo({ depth: 1 + seed * 3, route: 'dense' })
      const f = new Flight(course, seed)
      run(f, course.duration + 1)
      expect(f.phase).not.toBe('flying')
    }
  })
  it('arrives when nothing is in the way', () => {
    const f = empty()
    run(f, 59)
    expect(f.phase).toBe('flying')
    run(f, 1.1)
    expect(f.phase).toBe('arrived')
    expect(f.cues.at(-1)?.type).toBe('arrived')
  })
  it('stops changing once it is over', () => {
    const f = empty({ duration: 1 })
    run(f, 2)
    const at = f.time
    run(f, 1)
    expect(f.time).toBe(at)
  })
  it('replays the same way from the same seed', () => {
    const go = () => { const f = new Flight(courseTo({ depth: 4, route: 'steady' }), 9); run(f, 20); return [f.score, f.hull, f.rocks.length] }
    expect(go()).toEqual(go())
  })
  it('cannot be won by doing nothing, even with automatic shooting', () => {
    for (const depth of [1, 2, 5, 12]) for (const route of ['calm', 'steady', 'dense'] as const) for (let seed = 0; seed < 8; seed++) {
      const f = new Flight(courseTo({ depth, route }), seed * 13, true)
      while (f.phase === 'flying') f.step()
      expect(f.phase, `star ${depth}, ${route}`).toBe('lost')
    }
  }, 60_000)
  it('can be won by a careful pilot, early and late', () => {
    for (const [depth, least] of [[1, 7], [8, 5], [25, 2]] as const) {
      let won = 0
      for (let seed = 0; seed < 10; seed++) {
        const course = courseTo({ depth, route: 'steady' })
        const f = new Flight(course, seed + 100)
        for (let i = 0; f.phase === 'flying'; i++) { if (i % 8 === 0) autopilot(f); f.step() }
        if (f.phase === 'arrived') won++
      }
      expect(won, `flights won to star ${depth}`).toBeGreaterThanOrEqual(least)
    }
  }, 60_000)
})

describe('the ship', () => {
  it('takes three hits, with a safe moment after each', () => {
    const f = empty()
    for (let left = HULL - 1; left >= 0; left--) {
      still(f, 0, 'large')
      run(f, STEP)
      expect(f.hull).toBe(left)
      if (left) { still(f, 0, 'large'); run(f, 1); expect(f.hull).toBe(left); f.rocks = []; run(f, 1.5) }
    }
    expect(f.phase).toBe('lost')
  })
  it('loses its shield before its hull', () => {
    const f = empty()
    f.shield = true
    still(f, 0, 'small')
    run(f, STEP)
    expect([f.shield, f.hull]).toEqual([false, HULL])
  })
  it('stays inside its space', () => {
    const f = empty()
    f.controls.right = f.controls.up = true
    run(f, 4)
    expect(f.ship.x).toBeCloseTo(REACH_X)
    expect(f.ship.y).toBeCloseTo(REACH_Y)
  })
  it('goes where the pointer asks, and keys take over', () => {
    const f = empty()
    f.controls.aim = { x: 0.5, y: -0.5 }
    run(f, 3)
    expect(f.ship.x).toBeCloseTo(REACH_X / 2, 1)
    expect(f.ship.y).toBeCloseTo(-REACH_Y / 2, 1)
    f.controls.left = true
    run(f, 0.2)
    f.controls.left = false
    const x = f.ship.x
    run(f, 1)
    expect(Math.abs(f.ship.x - x)).toBeLessThan(1.5)
  })
})

describe('shooting', () => {
  it('never passes through a rock, even in one long step', () => {
    expect(sweep({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 100 }, { x: 0, y: 0, z: 50 }, { x: 0, y: 0, z: 40 }, 1)).toBeLessThan(1)
    expect(sweep({ x: 3, y: 0, z: 0 }, { x: 3, y: 0, z: 100 }, { x: 0, y: 0, z: 50 }, { x: 0, y: 0, z: 40 }, 1)).toBe(Infinity)
  })
  it('damages large rocks three times, then splits them', () => {
    const f = empty()
    const r = still(f, 20, 'large')
    for (const hp of [2, 1]) { f.pressFire(true); f.pressFire(false); run(f, 0.4); expect(r.hp).toBe(hp) }
    f.pressFire(true); f.pressFire(false); run(f, 0.4)
    expect(f.rocks.map(x => x.size)).toEqual(['medium', 'medium'])
    expect(f.score).toBe(20)
  })
  it('hits only the nearest rock with one shot', () => {
    const f = empty()
    const far = still(f, 30, 'small')
    still(f, 20, 'small')
    f.pressFire(true); f.pressFire(false)
    run(f, 0.6)
    expect(f.rocks).toEqual([far])
  })
  it('counts a tap between two frames', () => {
    const f = empty()
    f.pressFire(true)
    f.pressFire(false)
    run(f, STEP)
    expect(f.shots.length).toBe(1)
  })
  it('fires by itself only when asked to', () => {
    const a = empty({}, true); run(a, 1); expect(a.shots.length).toBeGreaterThan(3)
    const b = empty({}, false); run(b, 1); expect(b.shots.length).toBe(0)
  })
})

describe('time', () => {
  it('does not jump ahead after a long stall', () => {
    const f = empty()
    f.advance(30)
    expect(f.time).toBeLessThan(0.11)
    f.advance(NaN)
    f.advance(-5)
    expect(f.time).toBeLessThan(0.11)
  })
})

describe('extras', () => {
  it('sends saucers only on trips that have them', () => {
    const a = empty({ saucers: true }); run(a, 7); expect(a.saucer).not.toBeNull()
    const b = empty(); run(b, 30); expect(b.saucer).toBeNull()
  })
  it('clears the way with a nova', () => {
    const f = empty()
    still(f, 30, 'large', 6); still(f, 60, 'medium', -6); const far = still(f, FAR - 5, 'small')
    f.pickups.push({ id: 1, pos: { x: 0, y: 0, z: 0.1 }, power: 'nova' })
    run(f, STEP * 2)
    expect(f.rocks).toEqual([far])
  })
  it('lets go of held keys', () => {
    const f = empty()
    f.controls.left = true
    f.pressFire(true)
    f.release()
    expect(f.controls.left || f.controls.fire).toBe(false)
  })
})

describe('fuel', () => {
  it('runs out, and the flight is lost without damage', () => {
    const f = empty({ tank: 5 })
    run(f, 5.1)
    expect([f.phase, f.lostBy, f.hull]).toEqual(['lost', 'fuel', HULL])
  })
  it('comes from crystals, which land away from the ship but within reach', () => {
    for (let seed = 0; seed < 40; seed++) {
      const f = new Flight({ ...quiet, tank: 1e9 }, seed, false)
      ;(f as unknown as { nextRock: number }).nextRock = 1e9
      f.fuel = 0.2
      still(f, 40, 'small')
      f.pressFire(true); f.pressFire(false)
      run(f, 1.5)
      const c = f.crystals[0]
      expect(Math.hypot(c.pos.x, c.pos.y)).toBeGreaterThan(2.5)
      expect(Math.abs(c.pos.x) <= REACH_X && Math.abs(c.pos.y) <= REACH_Y).toBe(true)
      f.controls.aim = { x: c.pos.x / REACH_X, y: c.pos.y / REACH_Y }
      run(f, 3)
      expect(f.fuel).toBeCloseTo(0.4)
    }
  })
  it('cannot be got from iron, which shots do not harm', () => {
    const f = empty()
    const r = still(f, 20, 'medium')
    r.iron = true
    for (let i = 0; i < 6; i++) { f.pressFire(true); f.pressFire(false); run(f, 0.4) }
    expect(f.rocks).toEqual([r])
    expect(f.cues.filter(c => c.type === 'clang').length).toBe(6)
  })
  it('brings two storms on every trip', () => {
    const f = empty()
    run(f, 58)
    expect(f.cues.filter(c => c.type === 'storm').length).toBe(2)
  })
})
