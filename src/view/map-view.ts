import * as THREE from 'three'
import { choices, home, type Journey } from '../game/journey'
import { waysFrom, type Star } from '../game/map'
import { Flame } from './effects'
import { fit, type Band } from './fit'
import type { Models } from './models'
import { Sky, StarBall, starColor } from './star'
import { drawName } from './word'

/** How many layers of stars to draw ahead, and how far away each one is. The map itself never ends. */
const LAYERS = [26, 52, 92]
/** How high each layer sits in the view, from -1 to 1. Further ones are nearer the horizon. */
const HEIGHT = [-0.04, 0.17, 0.25]
const NAME_AT = 300

const same = (a: Star, b: Star) => a.depth === b.depth && a.lane === b.lane

interface Ball { star: Star; ball: StarBall; size: number; open: boolean }
interface Way { to: Star; line: THREE.Line; dot: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; name: { texture: THREE.Texture; ratio: number } }

/** Choosing the next star. The ship waits in front, the stars it can reach are ahead, and more lie beyond. */
export class MapView {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2400)
  private sky: Sky
  private world = new THREE.Group()
  private balls: Ball[] = []
  private ways: Way[] = []
  private name = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))
  private named: Star | null = null
  /** From 0 to 1 as a name comes up. */
  private risen = 0
  private ship = new THREE.Group()
  private flames: Flame[]
  private light = new THREE.DirectionalLight(0xffffff, 3)
  private journey: Journey | null = null
  private sway = new THREE.Vector2()
  private pan = 0
  private time = 0

  constructor(models: Models, env: THREE.Texture, renderer: THREE.WebGLRenderer) {
    this.sky = new Sky(renderer)
    this.scene.environment = env
    this.scene.environmentIntensity = 0.25
    this.ship.add(models.ship.clone())
    this.flames = models.engines.map(at => { const f = new Flame(0x1f7dff, 0.12, 1.35); f.position.copy(at); this.ship.add(f); return f })
    const key = new THREE.DirectionalLight(0xffffff, 2.2)
    key.position.set(-10, 14, 8)
    this.scene.add(this.sky, this.world, this.name, this.ship, key, this.light, this.light.target)
  }

  resize(w: number, h: number, ratio: number) {
    this.sky.ratio(ratio)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (this.journey) this.build(this.journey)
  }

  /** Keeps the name, the stars and the ship clear of the words. */
  fit(w: number, h: number, band: Band | null) { fit(this.camera, w, h, band, this.camera.aspect < 1 ? 0.26 : 0.2, 0.78) }

  show(j: Journey) {
    this.journey = j
    this.scene.background = this.sky.paint(home(j).hue)
    this.build(j)
  }

  /** A place in the view: `x` and `y` from -1 to 1 across the window, at a distance. */
  private at(x: number, y: number, z: number) {
    const up = Math.tan(this.camera.fov * Math.PI / 360) * z
    return new THREE.Vector3(x * up * this.camera.aspect, y * up, -z)
  }

  private build(j: Journey) {
    this.clear()
    const h = home(j), open = choices(j)
    const spots = new Map<string, THREE.Vector3>()
    const key = (s: Star) => `${s.depth}.${s.lane}`
    const add = (star: Star, layer: number, x: number) => {
      const p = this.at(x, HEIGHT[layer] + (star.y + (star.lane - 1) * 7) * 0.02, LAYERS[layer])
      spots.set(key(star), p)
      const ball = new StarBall(star.hue)
      ball.bright.value = [0.9, 0.5, 0.3][layer]
      // Narrow windows have less room for them.
      const size = star.size * [1.75, 1.5, 1.7][layer] * Math.min(1, 0.2 + 0.6 * this.camera.aspect)
      ball.position.copy(p)
      ball.scale.setScalar(size)
      this.world.add(ball)
      this.balls.push({ star, ball, size, open: layer === 0 })
    }
    open.forEach((s, i) => { add(s, 0, (i - (open.length - 1) / 2) * (open.length === 2 ? 0.86 : 0.6) * (this.camera.aspect > 1.9 ? 0.64 : 1)); this.way(s, spots.get(key(s))!) })
    // Further stars are only hinted at.
    let layer = open
    for (let d = 1; d < LAYERS.length; d++) {
      const next = new Map<number, Star>()
      for (const s of layer) for (const to of waysFrom(j.seed, s.depth, s.lane)) next.set(to.lane, to)
      for (const s of next.values()) add(s, d, (s.lane - 1) * [0, 0.46, 0.3][d])
      for (const s of layer) for (const to of waysFrom(j.seed, s.depth, s.lane)) this.link(spots.get(key(s))!, spots.get(key(to))!, 0.42 / d)
      layer = [...next.values()]
    }
    if (h.depth + 1 !== open[0].depth) throw new Error('the next stars are not one layer on')
    this.named = null
  }

  private clear() {
    for (const b of this.balls) b.ball.dispose()
    for (const w of this.ways) w.name.texture.dispose()
    this.world.traverse(o => { if (o instanceof THREE.Line || o.userData.dot) { (o as THREE.Line).geometry.dispose(); ((o as THREE.Line).material as THREE.Material).dispose() } })
    this.world.clear()
    this.balls = []
    this.ways = []
  }

  private link(a: THREE.Vector3, b: THREE.Vector3, opacity: number) {
    this.world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0x6f83c0, transparent: true, opacity, depthWrite: false })))
  }

  /** Where the ship waits. */
  private berth() { return this.at(0, -0.33, 12.5) }

  private way(to: Star, q: THREE.Vector3) {
    const p = this.berth()
    const curve = new THREE.QuadraticBezierCurve3(p, p.clone().lerp(q, 0.55).add(new THREE.Vector3(0, -0.9, 0)), q)
    const color = starColor(to.hue)
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(48)), new THREE.LineBasicMaterial({ color, transparent: true, depthWrite: false }))
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.2) }))
    dot.userData.dot = true
    this.world.add(line, dot)
    this.ways.push({ to, line, dot, curve, name: drawName(to.name, color) })
  }

  /** The reachable star under the pointer. Generous, so small stars are easy to click. */
  pick(ndc: THREE.Vector2): Star | null {
    let best: Star | null = null
    let near = 0.3
    for (const b of this.balls) {
      if (!b.open) continue
      const p = b.ball.position.clone().project(this.camera)
      const d = Math.hypot((p.x - ndc.x) * this.camera.aspect, p.y - ndc.y)
      if (d < near) { near = d; best = b.star }
    }
    return best
  }

  /** Just below a star on the screen, as fractions from the top left. */
  under(s: Star): { x: number; y: number } {
    const b = this.balls.find(o => same(o.star, s))
    if (!b) return { x: 0.5, y: 0.5 }
    const p = b.ball.position.clone()
    p.y -= b.ball.scale.x * 1.15 + 0.2
    p.project(this.camera)
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }
  }

  update(dt: number, chosen: Star, pointer: THREE.Vector2) {
    this.time += dt
    const t = this.time
    const way = this.ways.find(w => same(w.to, chosen))
    const goal = this.balls.find(b => same(b.star, chosen))
    if (!way || !goal) return

    if (!this.named || !same(this.named, chosen)) {
      this.named = chosen
      this.risen = 0
      this.name.material.map = way.name.texture
      this.name.material.needsUpdate = true
      this.light.color.copy(starColor(chosen.hue)).lerp(new THREE.Color(0xffffff), 0.3)
    }
    this.risen = Math.min(1, this.risen + dt / 0.7)
    const up = 1 - Math.pow(1 - this.risen, 3)
    const half = this.at(1, 1, NAME_AT)
    const wide = Math.min(2 * half.x * 0.78, 2 * half.y * (this.camera.aspect < 1 ? 0.09 : 0.18) * way.name.ratio), high = wide / way.name.ratio
    this.name.scale.set(wide, high, 1)
    this.name.position.set(0, half.y * 0.32 + high * (0.5 - 0.22 * (1 - up)), -NAME_AT)
    this.name.material.opacity = up

    for (const b of this.balls) {
      b.ball.tick(dt)
      const size = b.size * (b === goal ? 1.5 : 1), now = b.ball.scale.x
      b.ball.scale.setScalar(now + (size - now) * (1 - Math.exp(-7 * dt)))
      if (b.open) b.ball.bright.value += ((b === goal ? 1 : 0.5) - b.ball.bright.value) * (1 - Math.exp(-7 * dt))
    }
    for (const w of this.ways) {
      ;(w.line.material as THREE.LineBasicMaterial).opacity = w === way ? 1 : 0.22
      w.dot.visible = w === way
      w.dot.position.copy(w.curve.getPoint(0.12 + (t * 0.45) % 0.88))
    }

    // The ship turns its nose to the chosen star.
    this.ship.position.copy(this.berth()).add(new THREE.Vector3(0, Math.sin(t * 0.9) * 0.05, 0))
    const ahead = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), goal.ball.position.clone().sub(this.ship.position).normalize())
    const lean = -Math.sign(goal.ball.position.x) * Math.min(0.32, Math.abs(goal.ball.position.x) * 0.03) + Math.sin(t * 0.6) * 0.03
    ahead.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, 0, lean)))
    this.ship.quaternion.slerp(ahead, 1 - Math.exp(-4 * dt))
    for (const f of this.flames) f.tick(t, 0.6)
    this.light.position.copy(goal.ball.position)
    this.light.target.position.copy(this.ship.position)

    this.sway.lerp(pointer, 1 - Math.exp(-2.5 * dt))
    this.pan += (goal.ball.position.x * 0.05 - this.pan) * (1 - Math.exp(-3 * dt))
    this.camera.position.set(this.sway.x * 0.5 + this.pan, this.sway.y * 0.3, 0)
    this.camera.lookAt(this.sway.x * 0.15 + this.pan, this.sway.y * 0.1, -30)
    this.sky.position.copy(this.camera.position)
  }
}
