import { Rng } from './rng'
import type { Course } from './map'

/**
 * The rules of one flight. Nothing here knows about screens, clocks or drawing.
 *
 * The ship stays at z = 0 and everything else comes towards it, so z is the distance ahead.
 */
export const STEP = 1 / 120
export const MAX_FRAME = 0.1
/** How far the ship can move from the middle. */
export const REACH_X = 9
export const REACH_Y = 5
export const HULL = 3
export const POWER_S = 9
export const NOVA_REACH = 75
export const FAR = 150
const SHIP_R = 0.65
export const SHIP_SPEED = 17
const SHOT_SPEED = 120
const SHOT_R = 0.35
const SHOT_LIFE = 1.05
/** A shot also goes to a target this close to the line of sight: a little, and more further away. */
const HELP = 0.3
const HELP_FAR = 0.012
/** With no target, shots cross the line of sight this far ahead. */
const CROSS_Z = 90
const COOLDOWN = 0.16
const SAFE_S = 2
const PICKUP_R = 1.9
const COMBO_S = 2.5
const DROP_CHANCE = 0.1
const CRYSTAL_FUEL = 0.2
export const LOW_FUEL = 0.3
/** How likely a broken rock is to leave a crystal. Large rocks only split. */
const CRYSTAL: Record<Size, number> = { large: 0, medium: 0.35, small: 0.6 }
/** Storms start at these points of a flight, and last this many seconds. */
const STORMS = [0.38, 0.72]
const STORM_S = 7
const SAUCER_GAP = 16
const SAUCER_STAY = 11
const SAUCER_Z = 42
const BOLT_SPEED = 34

export type Size = 'large' | 'medium' | 'small'
export type Power = 'shield' | 'triple' | 'rapid' | 'nova'
export const RADIUS: Record<Size, number> = { large: 2.3, medium: 1.35, small: 0.75 }
export const TOUGH: Record<Size, number> = { large: 3, medium: 2, small: 1 }
const POINTS: Record<Size, number> = { large: 20, medium: 50, small: 100 }
const SMALLER: Record<Size, Size | null> = { large: 'medium', medium: 'small', small: null }

export interface V3 { x: number; y: number; z: number }
export interface Rock {
  id: number; pos: V3; vel: V3; size: Size; hp: number
  /** Iron cannot be broken by shots: it has to be dodged. */
  iron: boolean
  /** Which model to use, and how it tumbles. */
  shape: number; axis: V3; spin: number; turn: number
}
export interface Shot { id: number; pos: V3; vel: V3; life: number }
export interface Pickup { id: number; pos: V3; power: Power }
export interface Crystal { id: number; pos: V3; vel: V3 }
export interface Saucer { pos: V3; hp: number; time: number; reload: number; fromX: number; y: number }

/** Something to show or hear. The flight only announces it. */
export type PlainCue = 'shot' | 'hurt' | 'shieldHit' | 'lost' | 'arrived' | 'nova' | 'saucerDown' | 'saucerHit' | 'bolt' | 'saucer' | 'clang' | 'fuel' | 'lowFuel' | 'storm'
export type Cue =
  | { type: PlainCue; at: V3 }
  | { type: 'chip' | 'break'; at: V3; size: Size }
  | { type: 'power'; at: V3; power: Power }

/** Where the player looks along to shoot. `dir` has any length, and points ahead. */
export interface Sight { from: V3; dir: V3 }

export interface Controls {
  left: boolean; right: boolean; up: boolean; down: boolean; fire: boolean
  /** Where the pointer asks the ship to be, from -1 to 1 each way. Keys take over while held. */
  aim: { x: number; y: number } | null
  /** The line through the pointer. Without one, the guns point straight ahead of the ship. */
  sight: Sight | null
}

export type Phase = 'flying' | 'arrived' | 'lost'

export class Flight {
  phase: Phase = 'flying'
  time = 0
  score = 0
  hull = HULL
  /** From 1, a full tank, to 0. */
  fuel = 1
  lostBy: 'hull' | 'fuel' | null = null
  safe = 1.5
  shield = false
  triple = 0
  rapid = 0
  hits = 0
  comboLeft = 0
  ship = { x: 0, y: 0, vx: 0, vy: 0 }
  rocks: Rock[] = []
  shots: Shot[] = []
  bolts: Shot[] = []
  pickups: Pickup[] = []
  crystals: Crystal[] = []
  saucer: Saucer | null = null
  cues: Cue[] = []
  controls: Controls = { left: false, right: false, up: false, down: false, fire: false, aim: null, sight: null }
  /** What the next shot would go for. */
  locked: Rock | Saucer | null = null
  private rng: Rng
  private debt = 0
  private nextRock = 1
  private nextSaucer = 6
  private cooldown = 0
  private tapped = false
  private storms = 0
  private ids = 0

  constructor(readonly course: Course, seed: number, public autoFire = true) { this.rng = new Rng(seed) }

  /** From 0 at the first star to 1 at the next. */
  get progress(): number { return Math.min(1, this.time / this.course.duration) }
  /** Whether an asteroid storm is passing. */
  get storm(): boolean {
    return STORMS.some(s => { const t = this.time - s * this.course.duration; return t >= 0 && t < STORM_S })
  }
  get combo(): number { return Math.min(5, 1 + Math.floor(this.hits / 4)) }

  /** A quick tap between two frames still fires. */
  pressFire(down: boolean) {
    if (down && !this.controls.fire) this.tapped = true
    this.controls.fire = down
  }

  /** Lets go of every key, because their key-up events will not arrive. */
  release() {
    this.controls = { left: false, right: false, up: false, down: false, fire: false, aim: this.controls.aim, sight: this.controls.sight }
    this.tapped = false
  }

  /** Moves on by `dt` real seconds in fixed steps. A long stall is cut short. */
  advance(dt: number) {
    if (!(dt > 0)) return
    this.debt += Math.min(dt, MAX_FRAME)
    while (this.debt >= STEP) {
      this.debt -= STEP
      this.step()
    }
  }

  step() {
    if (this.phase !== 'flying') return
    this.time += STEP
    this.safe = Math.max(0, this.safe - STEP)
    this.triple = Math.max(0, this.triple - STEP)
    this.rapid = Math.max(0, this.rapid - STEP)
    this.comboLeft = Math.max(0, this.comboLeft - STEP)
    if (this.comboLeft === 0) this.hits = 0
    this.steer()
    this.fire()
    this.burn()
    this.spawn()
    this.flySaucer()
    this.moveShots()
    this.moveRocks()
    this.moveBolts()
    this.collect()
    this.rocks = this.rocks.filter(r => r.hp > 0 && r.pos.z > -14)
    if (this.phase === 'flying' && this.time >= this.course.duration) {
      this.phase = 'arrived'
      this.cue('arrived', this.shipAt())
    }
  }

  private shipAt(): V3 { return { x: this.ship.x, y: this.ship.y, z: 0 } }
  private cue(type: PlainCue, at: V3) { this.cues.push({ type, at: { ...at } }) }

  private steer() {
    const c = this.controls
    const s = this.ship
    const kx = Number(c.right) - Number(c.left)
    const ky = Number(c.up) - Number(c.down)
    let wantX = 0
    let wantY = 0
    if (kx || ky) {
      const k = SHIP_SPEED / Math.hypot(kx, ky)
      wantX = kx * k
      wantY = ky * k
      // Otherwise the ship would jump back to the pointer once the key is let go.
      c.aim = null
    } else if (c.aim) {
      wantX = (c.aim.x * REACH_X - s.x) * 9
      wantY = (c.aim.y * REACH_Y - s.y) * 9
      const fast = Math.hypot(wantX, wantY)
      if (fast > SHIP_SPEED * 1.5) { wantX *= SHIP_SPEED * 1.5 / fast; wantY *= SHIP_SPEED * 1.5 / fast }
    }
    const ease = 1 - Math.exp(-13 * STEP)
    s.vx += (wantX - s.vx) * ease
    s.vy += (wantY - s.vy) * ease
    s.x += s.vx * STEP
    s.y += s.vy * STEP
    if (Math.abs(s.x) > REACH_X) { s.x = Math.sign(s.x) * REACH_X; s.vx = 0 }
    if (Math.abs(s.y) > REACH_Y) { s.y = Math.sign(s.y) * REACH_Y; s.vy = 0 }
  }

  /** The nearest thing under the line of sight, or else the breakable thing closest to it. */
  private look(): Rock | Saucer | null {
    const { from, dir } = this.controls.sight ?? { from: this.shipAt(), dir: { x: 0, y: 0, z: 1 } }
    const len = Math.hypot(dir.x, dir.y, dir.z)
    let under: Rock | Saucer | null = null, beside: Rock | Saucer | null = null
    let nearest = Infinity, closest = 1
    const consider = (o: Rock | Saucer, r: number, iron: boolean) => {
      if (o.pos.z < 2 || o.hp <= 0 || !this.lead(o)) return
      const p = { x: o.pos.x - from.x, y: o.pos.y - from.y, z: o.pos.z - from.z }
      const along = (p.x * dir.x + p.y * dir.y + p.z * dir.z) / len
      if (along <= 0) return
      const off = Math.sqrt(Math.max(0, p.x * p.x + p.y * p.y + p.z * p.z - along * along)) - r
      if (off <= 0) { if (along < nearest) { nearest = along; under = o } }
      else {
        const k = off / (HELP + along * HELP_FAR)
        if (!iron && k < closest) { closest = k; beside = o }
      }
    }
    for (const r of this.rocks) consider(r, RADIUS[r.size], r.iron)
    if (this.saucer) consider(this.saucer, 2, false)
    return under ?? beside
  }

  /** The velocity of a shot that meets a moving target, or null if it is out of range. */
  private lead(o: Rock | Saucer): V3 | null {
    const v = 'vel' in o ? o.vel : { x: 0, y: 0, z: 0 }
    const p = { x: o.pos.x - this.ship.x, y: o.pos.y - this.ship.y, z: o.pos.z - 1 }
    const a = v.x * v.x + v.y * v.y + v.z * v.z - SHOT_SPEED * SHOT_SPEED
    const b = p.x * v.x + p.y * v.y + p.z * v.z
    const c = p.x * p.x + p.y * p.y + p.z * p.z
    const t = (-b - Math.sqrt(b * b - a * c)) / a
    return t > 0 && t < SHOT_LIFE ? { x: p.x / t + v.x, y: p.y / t + v.y, z: p.z / t + v.z } : null
  }

  private aimed(): V3 {
    const v = this.locked && this.lead(this.locked)
    if (v) return v
    const s = this.controls.sight
    if (!s || s.dir.z <= 0) return { x: 0, y: 0, z: SHOT_SPEED }
    const t = (CROSS_Z - s.from.z) / s.dir.z
    const to = { x: s.from.x + s.dir.x * t - this.ship.x, y: s.from.y + s.dir.y * t - this.ship.y, z: CROSS_Z - 1 }
    const k = SHOT_SPEED / Math.hypot(to.x, to.y, to.z)
    return { x: to.x * k, y: to.y * k, z: to.z * k }
  }

  private fire() {
    this.locked = this.look()
    this.cooldown = Math.max(0, this.cooldown - STEP)
    if (!(this.controls.fire || this.tapped || this.autoFire) || this.cooldown > 0) return
    this.tapped = false
    this.cooldown = this.rapid > 0 ? COOLDOWN / 2 : COOLDOWN
    const v = this.aimed()
    for (const side of this.triple > 0 ? [-1, 0, 1] : [0]) {
      this.shots.push({ id: ++this.ids, pos: { ...this.shipAt(), z: 1 }, vel: { ...v, x: v.x + side * 7 }, life: SHOT_LIFE })
    }
    this.cue('shot', this.shipAt())
  }

  private spawn() {
    // The last rocks pass before the ship arrives.
    if (this.time > this.course.duration - FAR / this.course.speed) return
    this.nextRock -= STEP
    if (this.nextRock > 0) return
    this.nextRock = this.course.gap * this.rng.span(0.6, 1.4) * (this.storm ? 0.5 : 1)
    // Some rocks come straight at the ship, so staying still is never safe.
    const iron = this.rng.unit() < this.course.iron
    const aimed = iron || this.rng.unit() < 0.35
    const at = {
      x: aimed ? this.ship.x + this.rng.span(-1, 1) : this.rng.span(-REACH_X - 2, REACH_X + 2),
      y: aimed ? this.ship.y + this.rng.span(-1, 1) : this.rng.span(-REACH_Y - 1.5, REACH_Y + 1.5),
      z: FAR,
    }
    const roll = this.rng.unit()
    const rock = this.addRock(at, iron ? (roll < 0.4 ? 'large' : 'medium') : roll < 0.45 ? 'large' : roll < 0.8 ? 'medium' : 'small', aimed ? 0 : 1)
    rock.iron = iron
  }

  addRock(at: V3, size: Size, drift = 1, push: V3 = { x: 0, y: 0, z: 0 }): Rock {
    const r = this.rng
    const axis = { x: r.span(-1, 1), y: r.span(-1, 1), z: r.span(-1, 1) }
    const len = Math.hypot(axis.x, axis.y, axis.z) || 1
    const rock: Rock = {
      id: ++this.ids, pos: { ...at }, size, hp: TOUGH[size], iron: false, shape: r.int(4),
      vel: { x: r.span(-1, 1) * drift + push.x, y: r.span(-0.6, 0.6) * drift + push.y, z: -this.course.speed * r.span(0.9, 1.15) + push.z },
      axis: { x: axis.x / len, y: axis.y / len, z: axis.z / len }, spin: r.span(0.3, 1.6), turn: r.span(0, 6.28),
    }
    this.rocks.push(rock)
    return rock
  }

  private moveShots() {
    for (const s of this.shots) {
      const from = { ...s.pos }
      s.pos.x += s.vel.x * STEP
      s.pos.y += s.vel.y * STEP
      s.pos.z += s.vel.z * STEP
      s.life -= STEP
      // The nearest thing along the whole step is hit, so a fast shot cannot pass through a rock.
      let best = Infinity
      let hit: Rock | 'saucer' | null = null
      for (const r of this.rocks) {
        if (r.hp <= 0) continue
        const before = { x: r.pos.x - r.vel.x * STEP, y: r.pos.y - r.vel.y * STEP, z: r.pos.z - r.vel.z * STEP }
        const t = sweep(from, s.pos, before, r.pos, RADIUS[r.size] + SHOT_R)
        if (t < best) { best = t; hit = r }
      }
      if (this.saucer) {
        const t = sweep(from, s.pos, this.saucer.pos, this.saucer.pos, 2.2)
        if (t < best) { best = t; hit = 'saucer' }
      }
      if (!hit) continue
      s.life = 0
      if (hit === 'saucer') this.hitSaucer()
      else this.hitRock(hit)
    }
    this.shots = this.shots.filter(s => s.life > 0)
  }

  private hitRock(r: Rock) {
    if (r.iron) { this.cue('clang', { x: r.pos.x, y: r.pos.y, z: r.pos.z - RADIUS[r.size] }); return }
    r.hp -= 1
    if (r.hp > 0) this.cues.push({ type: 'chip', at: { ...r.pos }, size: r.size })
    else this.breakRock(r)
  }

  private count(points: number) {
    this.hits += 1
    this.comboLeft = COMBO_S
    this.score += Math.round(points * this.combo * this.course.bonus)
  }

  private breakRock(r: Rock, reward = true) {
    r.hp = 0
    if (reward) this.count(POINTS[r.size])
    this.cues.push({ type: 'break', at: { ...r.pos }, size: r.size })
    const next = SMALLER[r.size]
    if (reward) this.leaveCrystal(r)
    if (next && reward) {
      const a = this.rng.span(0, Math.PI * 2)
      const push = this.rng.span(2.5, 4.5)
      for (const k of [1, -1]) {
        const dir = { x: Math.cos(a) * k, y: Math.sin(a) * k }
        const apart = RADIUS[next] * 0.8
        this.addRock({ x: r.pos.x + dir.x * apart, y: r.pos.y + dir.y * apart, z: r.pos.z }, next, 0.5, { x: dir.x * push, y: dir.y * push, z: 0 })
      }
    }
    if (reward && this.rng.unit() < DROP_CHANCE) this.drop(r.pos)
  }

  /**
   * Leaves a fuel crystal, thrown well clear of the ship's path so that it has to be fetched.
   * When fuel is low and none is on its way, the next rock always has one.
   */
  private leaveCrystal(r: Rock) {
    const wanted = this.fuel < LOW_FUEL && this.crystals.length === 0
    if (!wanted && this.rng.unit() >= CRYSTAL[r.size]) return
    const far = this.rng.span(3.6, 6)
    let to = { x: 0, y: 0 }
    for (let i = 0; i < 12; i++) {
      const a = this.rng.span(0, Math.PI * 2)
      to = { x: this.ship.x + Math.cos(a) * far, y: this.ship.y + Math.sin(a) * far * 0.8 }
      if (Math.abs(to.x) < REACH_X && Math.abs(to.y) < REACH_Y) break
    }
    to = { x: clamp(to.x, REACH_X), y: clamp(to.y, REACH_Y) }
    // It drifts to its place in the first second.
    this.crystals.push({ id: ++this.ids, pos: { ...r.pos }, vel: { x: to.x - r.pos.x, y: to.y - r.pos.y, z: 1 } })
  }

  private burn() {
    const before = this.fuel
    this.fuel = Math.max(0, this.fuel - STEP / this.course.tank)
    if (before >= LOW_FUEL && this.fuel < LOW_FUEL) this.cue('lowFuel', this.shipAt())
    if (this.fuel === 0) { this.lose('fuel'); return }
    if (this.storms < STORMS.length && this.time >= STORMS[this.storms] * this.course.duration) {
      this.storms += 1
      this.cue('storm', this.shipAt())
    }
  }

  private lose(why: 'hull' | 'fuel') {
    if (this.phase !== 'flying') return
    this.phase = 'lost'
    this.lostBy = why
    this.cue('lost', this.shipAt())
  }

  private drop(at: V3) {
    const roll = this.rng.unit()
    const power: Power = roll < 0.3 ? 'shield' : roll < 0.58 ? 'triple' : roll < 0.86 ? 'rapid' : 'nova'
    // Always somewhere the ship can get to.
    const pos = { x: clamp(at.x, REACH_X), y: clamp(at.y, REACH_Y), z: at.z }
    this.pickups.push({ id: ++this.ids, pos, power })
  }

  private moveRocks() {
    for (const r of [...this.rocks]) {
      r.pos.x += r.vel.x * STEP
      r.pos.y += r.vel.y * STEP
      r.pos.z += r.vel.z * STEP
      r.turn += r.spin * STEP
      if (r.hp <= 0 || this.safe > 0 || this.phase !== 'flying') continue
      if (dist(r.pos, this.shipAt()) < RADIUS[r.size] * 0.88 + SHIP_R) {
        this.breakRock(r, false)
        this.hurt()
      }
    }
  }

  private moveBolts() {
    for (const b of this.bolts) {
      b.pos.x += b.vel.x * STEP
      b.pos.y += b.vel.y * STEP
      b.pos.z += b.vel.z * STEP
      b.life -= STEP
      if (this.safe > 0 || dist(b.pos, this.shipAt()) > SHIP_R + 0.35) continue
      b.life = 0
      this.hurt()
    }
    this.bolts = this.bolts.filter(b => b.life > 0 && b.pos.z > -10)
  }

  private hurt() {
    if (this.phase !== 'flying') return
    this.safe = SAFE_S
    if (this.shield) {
      this.shield = false
      this.cue('shieldHit', this.shipAt())
      return
    }
    this.hull -= 1
    this.hits = 0
    this.triple = 0
    this.rapid = 0
    if (this.hull > 0) { this.cue('hurt', this.shipAt()); return }
    this.lose('hull')
  }

  private flySaucer() {
    if (!this.course.saucers) return
    const s = this.saucer
    if (!s) {
      this.nextSaucer -= STEP
      if (this.nextSaucer > 0 || this.time > this.course.duration - SAUCER_STAY - 2) return
      const fromX = this.rng.unit() < 0.5 ? -1 : 1
      this.saucer = { pos: { x: fromX * 40, y: 0, z: SAUCER_Z }, hp: 4, time: 0, reload: 2.5, fromX, y: this.rng.span(-2, 3) }
      this.cue('saucer', this.saucer.pos)
      return
    }
    s.time += STEP
    // It slides in, weaves across the way ahead, and slides out on the other side.
    const enter = 1 - smooth(s.time / 2)
    const leave = smooth((s.time - SAUCER_STAY + 2) / 2)
    s.pos.x = s.fromX * 40 * (enter - leave) + Math.sin(s.time * 0.9) * 7 * (1 - enter) * (1 - leave)
    s.pos.y = s.y + Math.sin(s.time * 1.7) * 1.8
    if (s.time > SAUCER_STAY) { this.endSaucer(); return }
    s.reload -= STEP
    if (s.reload > 0 || leave > 0) return
    s.reload = 1.5
    const to = { x: this.ship.x + this.rng.span(-1, 1) - s.pos.x, y: this.ship.y + this.rng.span(-1, 1) - s.pos.y, z: -s.pos.z }
    const k = BOLT_SPEED / Math.hypot(to.x, to.y, to.z)
    this.bolts.push({ id: ++this.ids, pos: { ...s.pos }, vel: { x: to.x * k, y: to.y * k, z: to.z * k }, life: 3 })
    this.cue('bolt', s.pos)
  }

  private endSaucer() {
    this.saucer = null
    this.nextSaucer = SAUCER_GAP
  }

  private hitSaucer(damage = 1) {
    const s = this.saucer
    if (!s) return
    s.hp -= damage
    if (s.hp > 0) { this.cue('saucerHit', s.pos); return }
    this.count(200)
    this.cue('saucerDown', s.pos)
    this.drop(s.pos)
    this.endSaucer()
  }

  private collect() {
    if (this.phase !== 'flying') return
    for (const c of this.crystals) {
      // vel.z counts down the drift; the crystal then holds its place across the way.
      const k = Math.min(STEP, Math.max(0, c.vel.z))
      c.vel.z -= STEP
      c.pos.x += c.vel.x * k
      c.pos.y += c.vel.y * k
      c.pos.z -= this.course.speed * 0.75 * STEP
      if (Math.abs(c.pos.z) > 1 || Math.hypot(c.pos.x - this.ship.x, c.pos.y - this.ship.y) > PICKUP_R) continue
      c.pos.z = -100
      this.fuel = Math.min(1, this.fuel + CRYSTAL_FUEL)
      this.cue('fuel', this.shipAt())
    }
    this.crystals = this.crystals.filter(c => c.pos.z > -8)
    for (const p of [...this.pickups]) {
      p.pos.z -= this.course.speed * 0.65 * STEP
      if (Math.abs(p.pos.z) > 1 || Math.hypot(p.pos.x - this.ship.x, p.pos.y - this.ship.y) > PICKUP_R) continue
      p.pos.z = -100
      this.cues.push({ type: 'power', at: this.shipAt(), power: p.power })
      if (p.power === 'shield') this.shield = true
      else if (p.power === 'triple') this.triple = POWER_S
      else if (p.power === 'rapid') this.rapid = POWER_S
      else this.nova()
    }
    this.pickups = this.pickups.filter(p => p.pos.z > -8)
  }

  /** Breaks everything near. The pieces are swept away too, so it always clears the way. */
  private nova() {
    this.cue('nova', this.shipAt())
    this.bolts = []
    for (const r of this.rocks) {
      if (r.hp <= 0 || r.pos.z > NOVA_REACH) continue
      this.count(POINTS[r.size])
      r.hp = 0
      this.cues.push({ type: 'break', at: { ...r.pos }, size: r.size })
    }
    this.hitSaucer(99)
    this.safe = Math.max(this.safe, 1)
  }
}

function clamp(v: number, k: number): number { return Math.max(-k, Math.min(k, v)) }
function smooth(t: number): number { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }
function dist(a: V3, b: V3): number { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) }

/** When two moving balls first touch during a step, from 0 to 1, or Infinity if they do not. */
export function sweep(a0: V3, a1: V3, b0: V3, b1: V3, r: number): number {
  const p = { x: a0.x - b0.x, y: a0.y - b0.y, z: a0.z - b0.z }
  const v = { x: a1.x - b1.x - p.x, y: a1.y - b1.y - p.y, z: a1.z - b1.z - p.z }
  const c = p.x * p.x + p.y * p.y + p.z * p.z - r * r
  if (c <= 0) return 0
  const a = v.x * v.x + v.y * v.y + v.z * v.z
  const b = p.x * v.x + p.y * v.y + p.z * v.z
  const d = b * b - a * c
  if (a === 0 || b >= 0 || d < 0) return Infinity
  const t = (-b - Math.sqrt(d)) / a
  return t <= 1 ? t : Infinity
}
