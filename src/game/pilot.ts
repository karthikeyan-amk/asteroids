import { RADIUS, REACH_X, REACH_Y, type Flight } from './flight'

/** Flies by itself: keeps clear of what is close, fetches crystals and lines up shots. */
export function autopilot(f: Flight, wobble = 0) {
  const c = f.controls
  const things = [...f.rocks.filter(r => r.hp > 0).map(r => ({ p: r.pos, v: r.vel, r: RADIUS[r.size], soft: !r.iron })), ...f.bolts.map(b => ({ p: b.pos, v: b.vel, r: 0.4, soft: false }))]
  const closing = f.course.speed * 0.75
  let bestX = 0, bestY = 0, best = Infinity
  for (let i = -8; i <= 8; i++) for (let j = -5; j <= 5; j++) {
    const x = (i / 8) * REACH_X, y = (j / 5) * REACH_Y
    let cost = 0.04 * Math.hypot(x - f.ship.x, y - f.ship.y) + 0.01 * Math.hypot(x, y)
    let target = 0
    for (const o of things) {
      const t = -o.p.z / o.v.z
      if (t < -0.05 || t > 3.2) continue
      const near = Math.hypot(o.p.x + o.v.x * t - x, o.p.y + o.v.y * t - y) - o.r - 0.9
      if (t < 1.5 && near < 0.7) cost += (0.7 - near) * 5 / (0.25 + t)
      if (o.soft && t > 0.55 && near < 0) target = Math.max(target, 0.9 / (0.6 + t))
    }
    cost -= target
    for (const k of f.crystals) {
      const t = k.pos.z / closing
      if (t < -0.02) continue
      const left = Math.max(0, k.vel.z)
      const off = Math.hypot(k.pos.x + k.vel.x * left - x, k.pos.y + k.vel.y * left - y)
      if (t < 2.2) cost += Math.min(off, 7) * (0.35 + 1.1 * (1 - f.fuel)) / (0.7 + t)
    }
    if (cost < best) { best = cost; bestX = x; bestY = y }
  }
  c.aim = { x: bestX / REACH_X + (Math.random() - 0.5) * wobble, y: bestY / REACH_Y + (Math.random() - 0.5) * wobble }
  f.pressFire(true)
}
