import { small } from './fit'
import * as THREE from 'three'
import { FAR, HULL, LOW_FUEL, POWER_S, RADIUS, REACH_X, type Flight } from '../game/flight'

const INK = '#d7f7f2', TEAL = '#7cf5e6', DIM = '#5f8f96', GREEN = '#4fe884', HOT = '#ff7d5c', AMBER = '#ffc45a'
const FONT = "'Avenir Next Condensed', 'DIN Condensed', 'Roboto Condensed', sans-serif-condensed, 'Arial Narrow', sans-serif"
const HIGH = 256

/**
 * Draws a part of the cockpit first, and at the very front of the depth range. Nothing outside can
 * poke through it, and whatever it hides costs nothing to draw.
 */
function inFront(o: THREE.Mesh, order = -10) {
  o.renderOrder = order
  o.onBeforeRender = r => { r.getContext().depthRange(0, 0.02) }
  o.onAfterRender = r => { r.getContext().depthRange(0, 1) }
}

/** One of the dashboard's working screens. */
class Screen {
  readonly mesh: THREE.Mesh
  readonly w: number
  private g: CanvasRenderingContext2D
  private texture: THREE.CanvasTexture
  /** `clear` is for a pane of glass, which only shows what is drawn on it. */
  constructor(wide: number, high: number, private clear = false) {
    const c = document.createElement('canvas')
    c.height = HIGH
    this.w = c.width = Math.round(HIGH * wide / high)
    this.g = c.getContext('2d')!
    this.texture = new THREE.CanvasTexture(c)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = 8
    // Marked in Blender by an empty whose up is out of the screen.
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(clear ? { map: this.texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } : { map: this.texture }))
    inFront(this.mesh, clear ? 10 : -10)
  }
  draw(paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const g = this.g
    g.fillStyle = this.clear ? '#000' : '#031014'
    g.fillRect(0, 0, this.w, HIGH)
    paint(g, this.w, HIGH)
    this.texture.needsUpdate = true
  }
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') {
  g.font = `600 ${size}px ${FONT}`
  g.fillStyle = color
  g.textAlign = align
  g.fillText(s, x, y)
}

/** A ring of light with a number in it. `y` is its middle as a part of the height; up to `red` it is a warning. */
function dial(g: CanvasRenderingContext2D, w: number, y: number, name: string, value: number, says: string, red = -1) {
  const cx = w / 2, cy = y * HIGH, r = 45
  const from = Math.PI * 0.75, sweep = Math.PI * 1.5
  const v = Math.max(0, Math.min(1, value))
  const color = v <= red ? HOT : TEAL
  g.lineWidth = 9
  const parts = 24
  for (let i = 0; i < parts; i++) {
    const a = from + sweep * i / parts
    g.strokeStyle = i / parts < v ? color : '#12303a'
    g.beginPath(); g.arc(cx, cy, r, a, a + sweep / parts * 0.62); g.stroke()
  }
  text(g, says, cx, cy + 11, 32, v <= red ? HOT : INK, 'center')
  text(g, name, cx, cy + 45, 19, DIM, 'center')
}

/** Light in the air: bright at the edges, with lines running up through it. */
function hologram(color: string) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uStatic: { value: 0 } },
    vertexShader: `uniform float uTime; uniform float uStatic; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        mv.x += uStatic * 0.012 * sin(mv.y * 900.0 + uTime * 60.0) * step(0.2, sin(uTime * 31.0));
        vY = mv.y; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float lines = 0.65 + 0.35 * sin(vY * 1500.0 - uTime * 9.0);
        gl_FragColor = vec4(uColor * (0.1 + 1.1 * edge) * lines, 1.0); }`,
  })
}

/** A curved gauge projected on the windscreen, to the left (-1) or right (1) of the view. */
class Arc extends THREE.Group {
  private fill: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private words = new Screen(0.13, 0.05, true)
  private said = ''
  constructor(private title: string, side: number) {
    super()
    const PARTS = 60
    const make = (r: number, wide: number, opacity: number) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r, r + wide, PARTS, 1, -0.55, 1.1), new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }))
      m.scale.x = side
      inFront(m, 10)
      this.add(m)
      return m
    }
    make(0.43, 0.002, 0.3)
    this.fill = make(0.42, 0.006, 0.75)
    this.words.mesh.geometry.rotateX(Math.PI / 2)
    this.words.mesh.position.set(side * 0.35, 0.265, 0)
    this.add(this.words.mesh)
    this.position.z = -1.1
  }
  show(k: number, color: string) {
    this.fill.geometry.setDrawRange(0, Math.round(60 * Math.max(0, Math.min(1, k))) * 6)
    this.fill.material.color.set(color)
  }
  label(value: string) {
    if (value === this.said) return
    this.said = value
    this.words.draw((g, w) => { text(g, this.title, w / 2, 110, 92, '#4f9aa0', 'center'); text(g, value, w / 2, 226, 118, INK, 'center') })
  }
}

/** The inside of the ship, seen from the pilot's seat. */
export class Cockpit extends THREE.Group {
  private left = new Screen(0.32, 0.19)
  private middle = new Screen(0.42, 0.19)
  private right = new Screen(0.32, 0.19)
  private dialsLeft = new Screen(0.13, 0.25)
  private dialsRight = new Screen(0.13, 0.25)
  private glass = new Screen(0.392, 0.2, true)
  private over = new Screen(0.232, 0.098)
  private stick: THREE.Object3D
  private throttle: THREE.Object3D
  private status: THREE.MeshStandardMaterial | null = null
  private cage: THREE.MeshBasicMaterial
  readonly lamp = new THREE.PointLight(0x7cf5e6, 0, 1.8)
  private wait = 0

  /** The ship and the star ahead, projected over the dashboard. */
  private holoShip = new THREE.Group()
  private holoStar = new THREE.Group()
  private shipLight = hologram(TEAL)
  private starLight = hologram(AMBER)
  /** How far the cockpit is moved, from the pilot's eyes. */
  lean = { y: 0, z: 0 }
  private overhead: THREE.Object3D[] = []
  private fuelArc = new Arc('FUEL', -1)
  private wayArc = new Arc('ARRIVAL', 1)

  /** On a phone the window matters most: the pilot leans in, and the flight display takes over the smallest readings. */
  shape(w: number, h: number) {
    const phone = small(w, h), tall = h > w
    this.lean = !phone ? { y: 0, z: 0 } : tall ? { y: -0.14, z: 0.42 } : { y: -0.1, z: 0.16 }
    this.fuelArc.visible = this.wayArc.visible = !phone
    this.holoShip.visible = this.holoStar.visible = !phone
    for (const o of this.overhead) o.visible = !phone
    // The edge of the screen cuts these off, and half a reading says nothing.
    for (const s of [this.left, this.right, this.dialsLeft, this.dialsRight]) s.mesh.visible = !phone
  }

  constructor(model: THREE.Object3D, ship: THREE.Object3D) {
    super()
    const tiny = ship.clone()
    tiny.traverse(o => { if (o instanceof THREE.Mesh) { o.material = this.shipLight; o.castShadow = o.receiveShadow = false; inFront(o, 11) } })
    this.holoShip.add(tiny)
    this.holoShip.scale.setScalar(0.062)
    this.holoShip.position.set(-0.36, -0.235, -1)
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.starLight)
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(1.03, 2), new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }))
    for (const m of [ball, cage]) { inFront(m, 11); this.holoStar.add(m) }
    this.cage = cage.material
    this.holoStar.position.set(0.36, -0.235, -1)
    this.add(this.holoShip, this.holoStar, this.fuelArc, this.wayArc)
    model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return
      const m = o.material as THREE.MeshStandardMaterial
      m.envMapIntensity = 2.2
      inFront(o)
      o.castShadow = o.receiveShadow = true
      if (m.name === 'status') this.status = m
    })
    const part = (name: string) => {
      const o = model.getObjectByName(name)
      if (!o) throw new Error(`cockpit.glb has no ${name}`)
      return o
    }
    part('screen_left').add(this.left.mesh)
    part('screen_middle').add(this.middle.mesh)
    part('screen_right').add(this.right.mesh)
    part('dials_left').add(this.dialsLeft.mesh)
    part('dials_right').add(this.dialsRight.mesh)
    part('glass').add(this.glass.mesh)
    part('screen_over').add(this.over.mesh)
    model.traverse(o => { if (/^(screen_)?over/.test(o.name)) this.overhead.push(o) })
    this.stick = part('stick')
    this.throttle = part('throttle')
    this.lamp.position.set(0, -0.2, -0.5)
    this.add(model)
  }

  /** Sets the colour of the star being flown to. */
  headFor(color: THREE.Color) {
    this.starLight.uniforms.uColor.value.copy(color)
    this.cage.color.copy(color)
  }

  update(f: Flight, dt: number, time: number) {
    const s = f.ship
    // The little ship copies the real one, and breaks up into static when it is hit.
    this.holoShip.rotation.set(0.35 + s.vy * 0.03, 0.5 + Math.sin(time * 0.4) * 0.5, -s.vx * 0.06, 'YXZ')
    this.shipLight.uniforms.uColor.value.set(f.hull === 1 ? HOT : f.hull < HULL ? AMBER : TEAL)
    this.shipLight.uniforms.uStatic.value = f.time > 1.5 ? Math.min(1, f.safe) : 0
    this.holoStar.rotation.y = time * 0.25
    this.holoStar.scale.setScalar(0.022 + 0.05 * f.progress)
    this.shipLight.uniforms.uTime.value = this.starLight.uniforms.uTime.value = time
    this.fuelArc.show(f.fuel, f.fuel < LOW_FUEL ? HOT : GREEN)
    this.wayArc.show(f.progress, TEAL)
    this.stick.rotation.set(-s.vy * 0.016, 0, -s.vx * 0.018)
    this.throttle.rotation.x = -0.35 + Math.sin(time * 37) * 0.004
    const alarm = f.hull === 1 || f.fuel < LOW_FUEL
    const on = alarm ? 0.35 + 0.65 * Math.abs(Math.sin(time * 5)) : 1
    if (this.status) {
      this.status.emissive.set(alarm ? 0xff3a18 : f.shield ? 0x35ebd9 : 0x2a8fa0)
      this.status.emissiveIntensity = on * 1.8
    }
    this.lamp.color.set(alarm ? 0xff5030 : 0x7cf5e6)
    this.lamp.intensity = alarm ? 0.35 * on : 0.12
    // Twenty times a second is plenty for the screens.
    this.wait -= dt
    if (this.wait > 0) return
    this.wait = 0.05
    this.left.draw((g, w) => this.gauges(g, w, f, time))
    this.middle.draw((g, w, h) => this.radar(g, w, h, f, time))
    this.right.draw((g, w) => this.trip(g, w, f))
    const nearest = Math.min(FAR, ...f.rocks.filter(r => r.pos.z > 0).map(r => r.pos.z))
    this.dialsLeft.draw((g, w) => {
      const speed = Math.hypot(f.course.speed, s.vx, s.vy), power = Math.max(f.triple, f.rapid)
      dial(g, w, 0.25, 'SPEED', speed / 60, String(Math.round(speed * 10)))
      dial(g, w, 0.75, 'POWER', power / POWER_S, power > 0 ? String(Math.ceil(power)) : '–')
    })
    this.dialsRight.draw((g, w) => {
      dial(g, w, 0.25, 'NEAREST', nearest / FAR, nearest < FAR ? String(Math.round(nearest)) : '–', 0.2)
      dial(g, w, 0.75, 'COMBO', f.combo / 5, `×${f.combo}`)
    })
    this.fuelArc.label(`${Math.ceil(f.fuel * 100)}%`)
    this.wayArc.label(`${Math.floor(f.progress * 100)}%`)
    this.over.draw((g, w, h) => this.weapons(g, w, h, f))
    this.glass.draw((g, w, h) => this.target(g, w, h, f))
  }

  /** The guns and the shield, overhead. A bar runs down while a stronger gun lasts. */
  private weapons(g: CanvasRenderingContext2D, w: number, h: number, f: Flight) {
    const left = Math.max(f.triple, f.rapid)
    const gun = f.triple > 0 && f.rapid > 0 ? 'TRIPLE RAPID' : f.triple > 0 ? 'TRIPLE' : f.rapid > 0 ? 'RAPID' : 'SINGLE'
    text(g, 'GUNS', 26, 74, 52, DIM)
    text(g, gun, w - 26, 76, 66, left > 0 ? AMBER : INK, 'right')
    g.fillStyle = '#12303a'
    g.fillRect(26, 100, w - 52, 20)
    g.fillStyle = AMBER
    g.fillRect(26, 100, (w - 52) * Math.min(1, left / POWER_S), 20)
    text(g, 'SHIELD', 26, h - 38, 52, DIM)
    text(g, f.shield ? 'UP' : 'NONE', w - 26, h - 36, 66, f.shield ? TEAL : '#4a6f78', 'right')
  }

  /** What the guns are locked on to, on the glass above the dashboard. */
  private target(g: CanvasRenderingContext2D, w: number, h: number, f: Flight) {
    const t = f.locked
    const iron = t !== null && 'iron' in t && t.iron
    const color = !t ? '#2b6c70' : iron ? HOT : AMBER
    g.strokeStyle = color
    g.lineWidth = 5
    for (const [x, y, dx, dy] of [[14, 14, 1, 1], [w - 14, 14, -1, 1], [14, h - 14, 1, -1], [w - 14, h - 14, -1, -1]]) {
      g.beginPath(); g.moveTo(x + dx * 34, y); g.lineTo(x, y); g.lineTo(x, y + dy * 34); g.stroke()
    }
    if (!t) { text(g, 'NO TARGET', w / 2, h / 2 + 18, 52, color, 'center'); return }
    text(g, !('size' in t) ? 'SAUCER' : iron ? 'IRON ROCK' : `${t.size.toUpperCase()} ROCK`, w / 2, 92, 62, color, 'center')
    text(g, iron ? 'CANNOT BREAK' : `${t.hp} ${t.hp === 1 ? 'HIT' : 'HITS'} TO BREAK`, w / 2, 150, 44, color, 'center')
    text(g, `${Math.round(t.pos.z)} m`, w / 2, 212, 52, INK, 'center')
  }

  private gauges(g: CanvasRenderingContext2D, w: number, f: Flight, time: number) {
    const low = f.fuel < LOW_FUEL
    const color = low ? (Math.sin(time * 10) > -0.3 ? HOT : '#6d3426') : GREEN
    text(g, 'FUEL', 28, 62, 44, low ? color : DIM)
    text(g, `${Math.ceil(f.fuel * 100)}%`, w - 28, 62, 52, low ? color : INK, 'right')
    g.fillStyle = '#12303a'
    g.fillRect(28, 80, w - 56, 34)
    g.fillStyle = color
    g.fillRect(28, 80, (w - 56) * f.fuel, 34)
    text(g, 'HULL', 28, 182, 44, f.hull === 1 ? HOT : DIM)
    if (f.shield) text(g, 'SHIELD', w - 28, 182, 40, TEAL, 'right')
    const one = (w - 56 - 24) / HULL
    for (let i = 0; i < HULL; i++) {
      g.fillStyle = i >= f.hull ? '#12303a' : f.hull === 1 ? HOT : TEAL
      g.fillRect(28 + i * (one + 12), 200, one, 30)
    }
  }

  /** What is ahead, seen from above. The ship is at the bottom, and red things are on course to hit it. */
  private radar(g: CanvasRenderingContext2D, w: number, h: number, f: Flight, time: number) {
    const reach = REACH_X * 1.7
    const x = (v: number) => w / 2 + (v - f.ship.x) / reach * (w / 2)
    const y = (z: number) => h - 34 - z / FAR * (h - 44)
    g.strokeStyle = '#12404a'
    g.lineWidth = 2
    for (const r of [0.25, 0.5, 0.75, 1]) { g.beginPath(); g.arc(w / 2, h - 34, r * h * 1.1, Math.PI, 0); g.stroke() }
    g.strokeStyle = '#1d5f68'
    g.beginPath(); g.moveTo(w / 2, h - 34); g.lineTo(w / 2, 0); g.stroke()
    const dot = (px: number, py: number, r: number, color: string) => { g.fillStyle = color; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill() }
    for (const r of f.rocks) {
      if (r.pos.z < 0) continue
      const t = -r.pos.z / r.vel.z
      const near = Math.hypot(r.pos.x + r.vel.x * t - f.ship.x, r.pos.y + r.vel.y * t - f.ship.y) < RADIUS[r.size] + 0.8
      dot(x(r.pos.x), y(r.pos.z), 5 + RADIUS[r.size] * 4, near ? HOT : r.iron ? '#8fa3b8' : '#a08a6c')
    }
    for (const c of f.crystals) if (c.pos.z > 0) dot(x(c.pos.x), y(c.pos.z), 9 + 2 * Math.sin(time * 9), GREEN)
    for (const p of f.pickups) if (p.pos.z > 0) dot(x(p.pos.x), y(p.pos.z), 9, AMBER)
    if (f.saucer) dot(x(f.saucer.pos.x), y(f.saucer.pos.z), 13, '#ff4f9a')
    for (const b of f.bolts) if (b.pos.z > 0) dot(x(b.pos.x), y(b.pos.z), 5, '#ff4f9a')
    g.fillStyle = TEAL
    g.beginPath(); g.moveTo(w / 2, h - 50); g.lineTo(w / 2 + 15, h - 16); g.lineTo(w / 2 - 15, h - 16); g.fill()
  }

  private trip(g: CanvasRenderingContext2D, w: number, f: Flight) {
    const left = Math.ceil(Math.max(0, f.course.duration - f.time))
    text(g, 'ARRIVAL', 28, 62, 44, DIM)
    text(g, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, w - 28, 68, 66, INK, 'right')
    g.fillStyle = '#12303a'
    g.fillRect(28, 88, w - 56, 14)
    g.fillStyle = TEAL
    g.fillRect(28, 88, (w - 56) * f.progress, 14)
    const on: [string, string][] = []
    if (f.storm) on.push(['ASTEROID STORM', HOT])
    if (f.triple > 0) on.push([`TRIPLE SHOT ${Math.ceil(f.triple)}`, AMBER])
    if (f.rapid > 0) on.push([`RAPID FIRE ${Math.ceil(f.rapid)}`, AMBER])
    if (!on.length) on.push([f.saucer ? 'SAUCER AHEAD' : 'ALL CLEAR', f.saucer ? '#ff4f9a' : DIM])
    on.slice(0, 2).forEach(([s, c], i) => text(g, s, 28, 164 + i * 56, 46, c))
  }
}
