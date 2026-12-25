import * as THREE from 'three'
import type { Star } from '../game/map'
import { Flame, rockMaterial } from './effects'
import { fit, type Band } from './fit'
import type { Models } from './models'
import { Sky, StarBall, starColor } from './star'
import { FONT } from './word'

/** How long the ship takes to fly into the star when the player starts. */
export const LEAVING_S = 1.7
/** The name stands this far away, with the ship in front of it and the sky behind. */
const FAR = 30
const PARTS = ['ASTER', 'IDS'] as const

const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }

/** The name with a gap where its O should be. Sizes are fractions of the whole width. */
function drawName(color: THREE.Color): { texture: THREE.Texture; ratio: number; starX: number; starR: number } {
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  g.font = FONT
  const cap = g.measureText('E').actualBoundingBoxAscent
  const [a, b] = PARTS.map(p => g.measureText(p).width)
  const gap = cap * 0.09
  c.width = Math.ceil(a + gap + cap + gap + b)
  c.height = Math.ceil(cap * 1.06)
  const x = a + gap + cap / 2, y = c.height / 2
  // The letters are lit by the star between them, and fall into shadow away from it.
  const light = g.createRadialGradient(x, y, cap * 0.4, x, y, x)
  const near = color.clone().lerp(new THREE.Color(1, 1, 1), 0.5)
  light.addColorStop(0, `#${near.getHexString()}`)
  light.addColorStop(0.5, '#d3d9ea')
  light.addColorStop(1, '#8590b2')
  g.font = FONT
  g.fillStyle = light
  g.textBaseline = 'alphabetic'
  const base = y + cap / 2
  g.fillText(PARTS[0], 0, base)
  g.fillText(PARTS[1], a + gap + cap + gap, base)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return { texture, ratio: c.width / c.height, starX: x / c.width - 0.5, starR: cap / 2 / c.width }
}

/** The opening scene: the game's name, with the player's own star for its O, and their ship before it. */
export class TitleView {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2400)
  private sky: Sky
  private name = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))
  private shape = { ratio: 4, starX: 0, starR: 0.1 }
  private star: StarBall | null = null
  private ship = new THREE.Group()
  private flames: Flame[]
  private rocks: { mesh: THREE.Mesh; at: THREE.Vector3; axis: THREE.Vector3; spin: number }[] = []
  private key = new THREE.DirectionalLight(0xffffff, 2.6)
  private back = new THREE.DirectionalLight(0xffffff, 2)
  private rest = new THREE.Vector3()
  private pose = new THREE.Quaternion()
  private sway = new THREE.Vector2()
  private time = 0
  private left = -1

  constructor(models: Models, env: THREE.Texture, renderer: THREE.WebGLRenderer) {
    this.sky = new Sky(renderer)
    this.scene.environment = env
    this.scene.environmentIntensity = 0.22
    this.ship.add(models.ship.clone())
    this.flames = models.engines.map(at => { const f = new Flame(0x1f7dff, 0.12, 1.35); f.position.copy(at); this.ship.add(f); return f })
    // Placed by hand, to leave the word and the buttons clear. Fractions of the view, and a distance.
    const spots: [number, number, number, number][] = [[-0.86, 0.02, 24, 0.95], [-0.42, 0.08, 27, 0.5], [0.93, 0.12, 15, 1.1], [0.62, 0.9, 25, 0.8], [-0.62, 0.95, 20, 0.6], [0.16, 0.0, 28, 0.36]]
    spots.forEach(([x, y, z, size], i) => {
      const shape = i % models.rocks.length
      const mesh = new THREE.Mesh(models.rocks[shape], rockMaterial(models.rockColors[shape]).material)
      mesh.scale.setScalar(size)
      mesh.castShadow = mesh.receiveShadow = true
      this.rocks.push({ mesh, at: new THREE.Vector3(x, y, z), axis: new THREE.Vector3(Math.sin(i * 7), 1, Math.cos(i * 5)).normalize(), spin: 0.06 + 0.03 * (i % 3) })
    })
    this.key.position.set(-14, 16, 10)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.bias = -0.0006
    this.key.shadow.normalBias = 0.02
    Object.assign(this.key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 60 })
    this.scene.add(this.sky, this.name, this.ship, this.key, this.key.target, this.back, this.back.target, ...this.rocks.map(r => r.mesh))
  }

  /** `sky` is the painted background the map already uses for this star. */
  show(home: Star, sky: THREE.Scene['background']) {
    if (this.star) { this.scene.remove(this.star); this.star.dispose() }
    this.star = new StarBall(home.hue)
    this.star.bright.value = 0.95
    this.scene.add(this.star)
    this.scene.background = sky
    const color = starColor(home.hue)
    this.back.color.copy(color).lerp(new THREE.Color(0xffffff), 0.35)
    this.name.material.map?.dispose()
    const { texture, ...shape } = drawName(color)
    this.name.material.map = texture
    this.name.material.needsUpdate = true
    this.shape = shape
    this.left = -1
    this.arrange()
  }

  /** The ship flies off into the star. */
  leave() { this.left = 0 }
  /** From 0 to 1 while leaving. */
  get gone(): number { return this.left < 0 ? 0 : Math.min(1, this.left / LEAVING_S) }

  set shadows(on: boolean) { this.key.castShadow = on }

  /** Keeps the name and the ship clear of the words. */
  fit(w: number, h: number, band: Band | null) {
    const tall = this.camera.aspect < 1
    fit(this.camera, w, h, band, tall ? 0.12 : 0.05, tall ? 0.66 : 0.84)
  }

  resize(w: number, h: number, ratio: number) {
    this.sky.ratio(ratio)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.arrange()
  }

  /** Fits the name to the window, then sets the star, the ship and the rocks around it. */
  private arrange() {
    const up = Math.tan(this.camera.fov * Math.PI / 360), side = up * this.camera.aspect
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x * side * z, y * up * z, -z)
    const tall = this.camera.aspect < 1
    // As wide as the window, unless that would make it too tall.
    const wide = Math.min(2 * side * FAR * 0.93, 2 * up * FAR * 0.42 * this.shape.ratio)
    const high = wide / this.shape.ratio
    this.name.scale.set(wide, high, 1)
    this.name.position.copy(at(0, tall ? 0.6 : 0.5, FAR))
    if (this.star) {
      this.star.position.copy(this.name.position).add(new THREE.Vector3(this.shape.starX * wide, 0, 0))
      this.star.scale.setScalar(this.shape.starR * wide * 1.04)
    }
    this.rest.copy(tall ? at(0.12, 0.02, Math.max(8.5, 6 / this.camera.aspect)) : at(0.3, -0.07, 6.4))
    for (const r of this.rocks) r.mesh.position.copy(at(r.at.x, r.at.y, r.at.z))
  }

  update(dt: number, pointer: THREE.Vector2) {
    this.time += dt
    if (this.left >= 0) this.left += dt
    const star = this.star
    if (!star) return
    star.tick(dt)
    const k = this.gone
    this.sway.lerp(pointer, 1 - Math.exp(-2.5 * dt))

    // At rest it hangs at an angle that shows it off. Leaving, it turns to the star and goes.
    const go = Math.pow(k, 2.7)
    const t = this.time
    this.ship.position.copy(this.rest).add(new THREE.Vector3(0, Math.sin(t * 0.8) * 0.05, 0)).lerp(star.position, go * 0.96)
    this.pose.setFromEuler(new THREE.Euler(0.42 + Math.sin(t * 0.6) * 0.015, 0.62, -0.34 + Math.sin(t * 0.5) * 0.03, 'YXZ'))
    const ahead = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), star.position.clone().sub(this.rest).normalize())
    this.ship.quaternion.copy(this.pose).slerp(ahead, ease(k * 2.4))
    for (const f of this.flames) f.tick(t, 0.55 + ease(k * 4) * 2.4)

    for (const r of this.rocks) r.mesh.quaternion.setFromAxisAngle(r.axis, t * r.spin + r.at.x * 9)

    const c = this.camera
    c.position.set(this.sway.x * 0.35, this.sway.y * 0.22, 0).lerp(star.position, Math.pow(k, 3.4) * 0.97)
    c.lookAt(new THREE.Vector3(this.sway.x * 0.1, this.sway.y * 0.06, -FAR).lerp(star.position, ease(k * 1.3)))
    this.sky.position.copy(c.position)

    // A little off the star itself, or a flat side of the hull would throw it straight back.
    this.back.position.copy(star.position).add(new THREE.Vector3(16, 10, 0))
    this.back.target.position.copy(this.ship.position)
    this.key.position.copy(this.ship.position).add(new THREE.Vector3(-14, 16, 10))
    this.key.target.position.copy(this.ship.position)
  }
}
