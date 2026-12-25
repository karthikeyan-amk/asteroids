import { afterEach, describe, expect, it, vi } from 'vitest'
import { Stats } from '../../src/stats'

function page(saved: string | null = null) {
  const kept = new Map<string, string>(saved ? [['star-to-star.stats', saved]] : [])
  const scripts: { src: string }[] = [], window: Record<string, unknown> = {}
  vi.stubGlobal('window', window)
  vi.stubGlobal('location', { hostname: 'example.test' })
  vi.stubGlobal('document', { cookie: '', createElement: () => ({}), head: { append: (s: { src: string }) => scripts.push(s) } })
  const sent = () => ((window.dataLayer ?? []) as IArguments[]).map(a => [...a])
  return { store: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) } }, scripts, sent }
}
afterEach(() => vi.unstubAllGlobals())

describe('statistics', () => {
  it('loads and counts nothing until the player allows it', () => {
    const p = page(), s = new Stats(p.store, true)
    s.count('flight_start')
    expect(s.asks).toBe(true)
    expect(p.scripts).toHaveLength(0)
    expect(p.sent()).toHaveLength(0)
  })
  it('counts once allowed, and remembers it', () => {
    const p = page(), s = new Stats(p.store, true)
    s.allow(true)
    s.count('star_reached', { stars: 2 })
    expect(p.scripts).toHaveLength(1)
    expect(p.sent().at(-1)).toEqual(['event', 'star_reached', { stars: 2 }])
    expect(new Stats(p.store, true).asks).toBe(false)
  })
  it('stops when refused, and does not ask again', () => {
    const p = page('yes'), s = new Stats(p.store, true)
    s.allow(false)
    const before = p.sent().length
    s.count('flight_start')
    expect(p.sent()).toHaveLength(before)
    expect(s.asks).toBe(false)
  })
  it('never runs while developing or in the demo', () => {
    const p = page('yes'), s = new Stats(p.store, false)
    s.count('flight_start')
    expect(s.asks).toBe(false)
    expect(p.scripts).toHaveLength(0)
  })
})
