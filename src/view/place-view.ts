import * as THREE from 'three'
import type { Star } from '../game/map'
import { Flame } from './effects'
import { fit, type Band } from './fit'
import type { Models } from './models'
import { Sky, StarBall, starColor } from './star'
import { drawName } from './word'

/** The star is a ball this big and this far away, with only the top of it in sight. */
const BALL = 60
const AWAY = 100
/** Where its edge crosses the middle of the window, from -1 at the bottom to 1 at the top. */
const HORIZON = -0.12
/** The name stands behind the star. */
const NAME_AT = 120
const RISE_S = 2.2

const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }
const settle = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3)
const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** Where a flight ends: over a star, whose name rises behind it like a sunrise. The ship is there, or the escape pod. */
export class PlaceView {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2400)
  private sky: Sky
  private star: StarBall | null = null
  private name = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))
  private ratio = 4
  private ship = new THREE.Group()
  private pod = new THREE.Group()
  private flames: Flame[]
  private podFlame = new Flame(0xff8a2b, 0.18, 1.3)
  private key = new THREE.DirectionalLight(0xffffff, 2.4)
  private glow = new THREE.DirectionalLight(0xffffff, 3)
  private sway = new THREE.Vector2()
  private safe = true
  private time = 0

  constructor(models: Models, env: THREE.Texture, renderer: THREE.WebGLRenderer) {
    this.sky = new Sky(renderer)
    this.scene.environment = env
    this.scene.environmentIntensity = 0.2
    this.ship.add(models.ship.clone())
    this.flames = models.engines.map(at => { const f = new Flame(0x1f7dff, 0.12, 1.35); f.position.copy(at); this.ship.add(f); return f })
    this.podFlame.position.copy(models.podEngine)
    this.pod.add(models.pod.clone(), this.podFlame)
    this.key.position.set(-8, 14, 8)
    this.glow.position.set(0, -10, -6)
    this.scene.add(this.sky, this.name, this.ship, this.pod, this.key, this.glow)
  }

  /** `safe` is whether the ship made it. Otherwise the escape pod comes in. */
  show(at: Star, safe: boolean) {
    if (this.star) { this.scene.remove(this.star); this.star.dispose() }
    const color = starColor(at.hue)
    this.star = new StarBall(at.hue)
    this.star.bright.value = safe ? 1 : 0.6
    // So much glow this close would hide everything in haze.
    this.star.glow.value = safe ? 0.3 : 0.26
    this.star.scale.setScalar(BALL)
    this.scene.add(this.star)
    this.scene.background = this.sky.paint(at.hue)
    this.glow.color.copy(color).lerp(new THREE.Color(0xffffff), 0.25)
    this.name.material.map?.dispose()
    const { texture, ratio } = drawName(at.name, color)
    this.name.material.map = texture
    this.name.material.needsUpdate = true
    this.ratio = ratio
    this.safe = safe
    this.ship.visible = safe
    this.pod.visible = !safe
    this.time = calm.matches ? 9 : 0
  }

  /** Keeps the name and the ship clear of the words. */
  fit(w: number, h: number, band: Band | null) {
    const tall = this.camera.aspect < 1
    fit(this.camera, w, h, band, tall ? 0.47 : 0.26, tall ? 0.69 : 0.6)
  }

  resize(w: number, h: number, ratio: number) {
    this.sky.ratio(ratio)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  update(dt: number, pointer: THREE.Vector2) {
    if (!this.star) return
    this.time += dt
    const t = this.time
    this.star.tick(dt)
    this.star.rotation.y += dt * 0.004
    const up = Math.tan(this.camera.fov * Math.PI / 360), side = up * this.camera.aspect
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x * side * z, y * up * z, -z)
    const down = Math.atan(HORIZON * up) - Math.asin(BALL / AWAY)
    this.star.position.set(0, Math.sin(down) * AWAY, -Math.cos(down) * AWAY)

    const wide = Math.min(2 * side * NAME_AT * 0.86, 2 * up * NAME_AT * 0.3 * this.ratio)
    const high = wide / this.ratio
    const foot = HORIZON * up * NAME_AT
    const rise = settle((t - 0.2) / RISE_S)
    this.name.scale.set(wide, high, 1)
    // Its feet stay a little below the horizon.
    this.name.position.set(0, foot + high * (-0.55 + rise * 0.98), -NAME_AT)

    const craft = this.safe ? this.ship : this.pod
    const come = settle(t / 2.8)
    const narrow = this.camera.aspect < 1
    const rest = this.safe ? at(narrow ? 0.3 : 0.56, -0.2, 9.5) : at(narrow ? 0.35 : 0.5, -0.2, 7)
    const start = this.safe ? at(1.5, -0.9, 4) : at(-0.7, 1.3, 14)
    craft.position.copy(start).lerp(rest, come).add(new THREE.Vector3(0, Math.sin(t * 0.8) * 0.05, 0))
    if (this.safe) craft.rotation.set(0.12, 0.95 - 0.25 * come, 0.5 * (1 - come) - 0.12 + Math.sin(t * 0.5) * 0.03, 'YXZ')
    else craft.rotation.set(-0.35, -2.2, 0.25 + Math.sin(t * 0.7) * 0.08 + (1 - come) * 2, 'YXZ')
    for (const f of this.flames) f.tick(t, 0.35 + 1.4 * (1 - smooth(t / 2.6)))
    this.podFlame.tick(t, 0.25 + 1.1 * (1 - smooth(t / 2.6)))

    this.sway.lerp(pointer, 1 - Math.exp(-2.5 * dt))
    this.camera.position.set(this.sway.x * 0.3, this.sway.y * 0.18, 0)
    this.camera.lookAt(this.sway.x * 0.1, this.sway.y * 0.06, -30)
    this.sky.position.copy(this.camera.position)
  }
}
