import { describe, expect, it } from 'vitest'
import { arrive, choices, home, newJourney } from '../../src/game/journey'
import { courseTo, starAt, waysFrom } from '../../src/game/map'
import { loadJourney, loadOptions, saveJourney, saveOptions, type Store } from '../../src/save'

function store(start: Record<string, string> = {}): Store & { all: Record<string, string> } {
  return { all: start, getItem(k) { return this.all[k] ?? null }, setItem(k, v) { this.all[k] = v } }
}

describe('the map', () => {
  it('is the same every time for the same seed', () => {
    expect(starAt(5, 40, 2)).toEqual(starAt(5, 40, 2))
    expect(starAt(5, 40, 2)).not.toEqual(starAt(6, 40, 2))
  })
  it('always has two or three different ways on, however far out', () => {
    for (let seed = 0; seed < 30; seed++) for (const depth of [0, 1, 7, 500, 100_000]) for (let lane = 0; lane < 3; lane++) {
      const ways = waysFrom(seed, depth, lane)
      expect([2, 3]).toContain(ways.length)
      expect(new Set(ways.map(w => w.route)).size).toBe(ways.length)
      expect(ways.every(w => w.depth === depth + 1)).toBe(true)
    }
  })
  it('gets harder up to a limit', () => {
    const at = (depth: number) => courseTo({ depth, route: 'steady' })
    expect(at(1).duration).toBe(60)
    expect(at(2).duration).toBe(65)
    expect(at(1000)).toEqual(at(2000))
    expect(at(1000).duration).toBe(150)
    expect(at(1).saucers).toBe(false)
    expect(at(2).saucers).toBe(true)
  })
})

describe('a journey', () => {
  it('moves to the star that was reached and keeps the points', () => {
    const j = newJourney(3)
    const to = choices(j)[0]
    const k = arrive(j, to, 500)
    expect(home(k)).toEqual(to)
    expect(k.score).toBe(500)
    expect(j.lanes.length).toBe(1)
  })
  it('ignores a star that cannot be reached', () => {
    const j = newJourney(3)
    expect(arrive(j, starAt(3, 9, 0), 500)).toBe(j)
  })
})

describe('saving', () => {
  it('brings back the journey and the options', () => {
    const s = store()
    const j = arrive(newJourney(8), choices(newJourney(8))[1], 70)
    saveJourney(s, j)
    saveOptions(s, { steering: 'tilt', muted: true, music: false, autoFire: true, view: 'ride', graphics: 'saver' })
    expect(loadJourney(s)).toEqual(j)
    expect(loadOptions(s)).toEqual({ steering: 'tilt', muted: true, music: false, autoFire: true, view: 'ride', graphics: 'saver' })
  })
  it('treats missing or damaged data as no journey', () => {
    for (const bad of ['', '{', 'null', '7', '[]', '{"seed":1}', '{"seed":1,"score":-4,"lanes":[1]}', '{"seed":1,"score":0,"lanes":[]}', '{"seed":1,"score":0,"lanes":[9]}', '{"seed":1,"score":0,"lanes":"1"}']) {
      expect(loadJourney(store({ 'star-to-star.journey': bad })), bad).toBeNull()
    }
    expect(loadOptions(store({ 'star-to-star.options': '{' }))).toEqual({ steering: 'drag', muted: false, music: true, autoFire: false, view: 'cockpit', graphics: 'balanced' })
    expect(loadOptions(store({ 'star-to-star.options': '{"view":"toString"}' })).view).toBe('cockpit')
  })
  it('plays on when the browser refuses to save', () => {
    const s: Store = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('full') } }
    expect(loadJourney(s)).toBeNull()
    expect(() => saveJourney(s, newJourney(1))).not.toThrow()
  })
})

it('keeps the stars of a layer apart on the map', () => {
  for (let seed = 0; seed < 200; seed++) for (let lane = 0; lane < 2; lane++) {
    expect(starAt(seed, 3, lane).y - starAt(seed, 3, lane + 1).y).toBeGreaterThan(5)
  }
})
