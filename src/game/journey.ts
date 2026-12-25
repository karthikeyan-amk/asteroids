import { starAt, waysFrom, type Star } from './map'

/** Everything that is kept between flights. Only an arrival changes it. */
export interface Journey {
  seed: number
  /** The lane of each star reached, starting with the first star. */
  lanes: number[]
  score: number
}

export function newJourney(seed: number): Journey { return { seed: seed >>> 0, lanes: [1], score: 0 } }

export function home(j: Journey): Star {
  const depth = j.lanes.length - 1
  return starAt(j.seed, depth, j.lanes[depth])
}

/** The stars reached so far, oldest first, up to the last `n`. */
export function trail(j: Journey, n: number): Star[] {
  const from = Math.max(0, j.lanes.length - n)
  return j.lanes.slice(from).map((lane, i) => starAt(j.seed, from + i, lane))
}

export function choices(j: Journey): Star[] {
  const h = home(j)
  return waysFrom(j.seed, h.depth, h.lane)
}

/** The journey after reaching `star`. There is no matching function for failing: nothing changes. */
export function arrive(j: Journey, star: Star, points: number): Journey {
  if (!choices(j).some(s => s.depth === star.depth && s.lane === star.lane)) return j
  return { ...j, lanes: [...j.lanes, star.lane], score: j.score + points }
}
