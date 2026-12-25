import { Rng, mix } from './rng'

/** The map is a row of layers, each with three stars. Every trip goes one layer on, for ever. */
export const LANES = 3
export type Route = 'calm' | 'steady' | 'dense'

export interface Star {
  depth: number
  lane: number
  name: string
  /** Hue from 0 to 1, and a size around 1. */
  hue: number
  size: number
  /** Where it sits on the map. */
  x: number
  y: number
  z: number
  /** How crowded the way to this star is. */
  route: Route
}

const HEAD = ['Al', 'Bel', 'Cor', 'Den', 'Er', 'Fom', 'Gan', 'Hal', 'Ix', 'Jun', 'Kor', 'Lyr', 'Mir', 'Nev', 'Or', 'Pol', 'Ras', 'Sol', 'Tav', 'Ul', 'Ve', 'Zan']
const MID = ['a', 'e', 'i', 'o', 'u', 'ae', 'io', 'ara', 'eni', 'ola']
const TAIL = ['bar', 'dra', 'gol', 'kab', 'lon', 'mar', 'nis', 'phe', 'ris', 'shan', 'tair', 'vega', 'xis', 'zar']
/** Real star colours: red, orange, yellow, blue-white and blue. */
const HUES = [0.015, 0.06, 0.12, 0.56, 0.62]

export function starAt(seed: number, depth: number, lane: number): Star {
  // One shuffle per layer, so the choices ahead always differ.
  const layer = new Rng(mix(seed, depth, 77))
  const routes: Route[] = ['calm', 'steady', 'dense']
  const hues = [...HUES]
  for (const list of [routes, hues] as unknown[][]) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = layer.int(i + 1)
      ;[list[i], list[j]] = [list[j], list[i]]
    }
  }
  const r = new Rng(mix(seed, depth, lane))
  const name = HEAD[r.int(HEAD.length)] + MID[r.int(MID.length)] + TAIL[r.int(TAIL.length)]
  return {
    depth, lane, name, hue: hues[lane], size: r.span(0.75, 1.35), route: routes[lane],
    x: depth * 12 + r.span(-2, 2), y: (lane - 1) * -7 + r.span(-0.8, 0.8), z: r.span(-2.5, 2.5),
  }
}

/** The two or three stars that can be reached from this one. */
export function waysFrom(seed: number, depth: number, lane: number): Star[] {
  const r = new Rng(mix(seed, depth, lane, 991))
  const skip = r.unit() < 0.5 ? -1 : r.int(LANES)
  const out: Star[] = []
  for (let l = 0; l < LANES; l++) if (l !== skip) out.push(starAt(seed, depth + 1, l))
  return out
}

export interface Course {
  /** Seconds from star to star. */
  duration: number
  /** Seconds between rocks. */
  gap: number
  /** How fast rocks come at the ship, in units a second. */
  speed: number
  /** Seconds a full tank lasts. Always far less than the trip, so crystals have to be collected. */
  tank: number
  /** The share of rocks that are iron. */
  iron: number
  saucers: boolean
  bonus: number
}

/** How hard the trip to `star` is. Trips get longer, faster and busier, up to a limit. */
export function courseTo(star: Pick<Star, 'depth' | 'route'>): Course {
  const n = Math.max(0, star.depth - 1)
  const crowd = { calm: 1.3, steady: 1, dense: 0.72 }[star.route]
  return {
    duration: Math.min(150, 60 + 5 * n),
    gap: Math.max(0.42, 1.05 - 0.045 * n) * crowd,
    speed: Math.min(46, 27 + 1.2 * n),
    tank: { calm: 33, steady: 27, dense: 25 }[star.route],
    iron: Math.min(0.3, 0.13 + 0.015 * n),
    // From the second star on.
    saucers: star.depth >= 2,
    bonus: { calm: 1, steady: 1.25, dense: 1.6 }[star.route],
  }
}
