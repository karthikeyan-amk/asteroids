import { LANES } from './game/map'
import type { Journey } from './game/journey'
import { VIEWS, type View } from './game/ride'

/** Progress and options, kept in the browser. */
/** How much the graphics card is asked to do. */
export const GRAPHICS = ['saver', 'balanced', 'best'] as const
export type Graphics = (typeof GRAPHICS)[number]
/** How a phone is steered. */
export type Steering = 'drag' | 'tilt'
export interface Options { steering: Steering; muted: boolean; music: boolean; autoFire: boolean; view: View; graphics: Graphics }
export interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void }

const JOURNEY = 'star-to-star.journey'
const OPTIONS = 'star-to-star.options'

function read(store: Store, key: string): unknown {
  try { return JSON.parse(store.getItem(key) ?? 'null') } catch { return null }
}
function write(store: Store, key: string, value: unknown) {
  // A full or blocked store must not stop the game.
  try { store.setItem(key, JSON.stringify(value)) } catch { /* play on without saving */ }
}

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

/** The saved journey, or null when there is none or it is damaged. */
export function loadJourney(store: Store): Journey | null {
  const j = read(store, JOURNEY) as Partial<Journey> | null
  if (!j || typeof j !== 'object' || !whole(j.seed) || !whole(j.score)) return null
  if (!Array.isArray(j.lanes) || j.lanes.length === 0 || !j.lanes.every(l => whole(l) && l < LANES)) return null
  return { seed: j.seed, score: j.score, lanes: [...j.lanes] }
}
export function saveJourney(store: Store, j: Journey) { write(store, JOURNEY, j) }

export function loadOptions(store: Store): Options {
  const o = read(store, OPTIONS) as Partial<Options> | null
  return { steering: o?.steering === 'tilt' ? 'tilt' : 'drag', muted: o?.muted === true, music: o?.music !== false, autoFire: o?.autoFire === true, view: VIEWS.find(v => v === o?.view) ?? 'cockpit', graphics: GRAPHICS.find(g => g === o?.graphics) ?? 'balanced' }
}
export function saveOptions(store: Store, o: Options) { write(store, OPTIONS, o) }
