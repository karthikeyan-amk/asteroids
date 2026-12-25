import * as THREE from 'three'
import { FAR, NOVA_REACH, RADIUS, TOUGH, type Cue, type Flight, type Rock, type Sight, type V3 } from '../game/flight'
import type { Star } from '../game/map'
import { flyTowards, rides, type View } from '../game/ride'
import { Cockpit } from './cockpit'
import { Flame, Particles, Puffs, bubble, rockMaterial } from './effects'
import type { Models } from './models'
import { Sky, StarBall, starColor } from './star'

export const POWER_COLOR = { shield: 0x35ebd9, triple: 0xffd95a, rapid: 0xff7a2b, nova: 0xe6edff }
export const ENDING_S = { arrived: 4.8, lost: 5.4 }
/** A flight opens with a wide view of the ship for this long, then the camera glides to the player's view. */
const OPENING_S = 1.1
const GLIDE_S = 1.9
/** On arrival the ship waits for the camera to come outside before it flies on. */
const PARTING_S = 1.3
/** How far through a glide the camera passes the canopy. */
const CANOPY = 0.95
const LENS = { cockpit: 74, ride: 68, chase: 60 }
const DUST = 260
const SHOTS = 96

const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }
/** Where the camera sits on the ship. */
const SEAT = { cockpit: new THREE.Vector3(0, 0.3, 0), ride: new THREE.Vector3(0, 1.15, 3.3) }
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const place = (p: V3) => new THREE.Vector3(p.x, p.y, -p.z)

/** A soft round glow, for things that have to be seen from far away. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  // Falls off quickly, so the edge of the glow cannot be seen.
  for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${0.7 * Math.pow(1 - i / 10, 3.5)})`)
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

interface RockMesh { mesh: THREE.Mesh; damage: { value: number }; age: number; shape: number; iron: boolean }

/** Shows one flight. It reads the rules and never changes them. */
export class FlightView {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2400)
  private sky: Sky
  private target: StarBall | null = null
  private origin: StarBall | null = null
  private sun = new THREE.DirectionalLight(0xffffff, 3.2)
  private rim = new THREE.DirectionalLight(0x5f8dff, 0.35)
  private ship = new THREE.Group()
  private flames: Flame[]
  private pod = new THREE.Group()
  private podFlame: Flame
  private saucer: THREE.Object3D
  private shield = bubble(0x35ebd9)
  private nova = bubble(0xd9e4ff)
  private novaAge = 9
  private rocks = new Map<number, RockMesh>()
  private spare: RockMesh[] = []
  private pickups = new Map<number, THREE.Object3D>()
  private crystals = new Map<number, THREE.Object3D>()
  private puffs = new Puffs()
  private halo = new THREE.SpriteMaterial({ color: 0x3dff7a, map: glowTexture(), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
  private shots: THREE.InstancedMesh
  private bolts: THREE.InstancedMesh
  private particles = new Particles()
  private dust: THREE.LineSegments
  private dustAt: THREE.Vector3[]
  private sights: THREE.LineSegments[]
  private flash = new THREE.PointLight(0xffa050, 0, 60, 1.6)
  private cockpit: Cockpit
  /** The view the player chose, and the one the camera is at or gliding to. */
  private view: View = 'chase'
  private at: View = 'chase'
  /** Where a glide started: a camera pose relative to the ship. `k` runs from 0 to 1. */
  private glide = { pos: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: 60, inside: false, k: 1 }
  private fov = 60
  private ratio = 1
  /** Whether the camera is in the cockpit now. */
  inside = false
  /** How dark it is as the camera passes through the canopy, from 0 to 1. */
  shade = 0
  private shake = 0
  private time = 0
  /** Seconds since the flight ended. */
  ending = 0

  constructor(private models: Models, env: THREE.Texture, renderer: THREE.WebGLRenderer) {
    this.sky = new Sky(renderer)
    const s = this.scene
    s.environment = env
    // Space has one strong light and almost nothing to fill the shadows.
    s.environmentIntensity = 0.16
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.02
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 90 })
    this.sun.position.set(0, 26, -80)
    this.rim.position.set(-20, 12, 30)
    this.ship.add(models.ship)
    this.flames = models.engines.map(at => { const f = new Flame(0x1f7dff, 0.12, 1.35); f.position.copy(at); this.ship.add(f); return f })
    this.pod.add(models.pod)
    this.podFlame = new Flame(0xff8a2b, 0.18, 1.3)
    this.podFlame.position.copy(models.podEngine)
    this.pod.add(this.podFlame)
    this.saucer = models.saucer
    this.saucer.scale.setScalar(2)
    this.shield.scale.setScalar(1.75)
    const bolt = (color: THREE.Color, r: number, len: number) => {
      const g = new THREE.CapsuleGeometry(r, len, 3, 8)
      g.rotateX(Math.PI / 2)
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color }), SHOTS)
      m.frustumCulled = false
      m.count = 0
      return m
    }
    this.shots = bolt(new THREE.Color(3.4, 2.7, 1.1), 0.055, 1.7)
    this.bolts = bolt(new THREE.Color(4, 0.5, 1.5), 0.15, 0.7)
    this.dustAt = Array.from({ length: DUST }, () => new THREE.Vector3((Math.random() - 0.5) * 70, (Math.random() - 0.5) * 44, 12 - Math.random() * 170))
    const dg = new THREE.BufferGeometry()
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 6), 3))
    this.dust = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: 0x8fb0e6, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }))
    this.dust.frustumCulled = false
    // Two sights ahead of the ship show where its shots go.
    this.sights = [[0.95, 26], [0.6, 60]].map(([k, z]) => {
      const p: number[] = []
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.push(x * k, y * k, 0, x * k * 0.45, y * k, 0, x * k, y * k, 0, x * k, y * k * 0.45, 0)
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x7cf5e6, transparent: true, opacity: 0.75, depthTest: false }))
      l.position.z = -z
      return l
    })
    this.cockpit = new Cockpit(models.cockpit, models.ship)
    s.add(this.cockpit, this.cockpit.lamp)
    s.add(this.sky, this.sun, this.sun.target, this.rim, new THREE.HemisphereLight(0x5d78b8, 0x1c1420, 0.16), this.ship, this.pod, this.saucer, this.shield, this.nova,
      this.shots, this.bolts, this.particles, this.puffs, this.dust, this.flash, ...this.sights)
  }

  /** `ratio` is how many pixels are drawn for each one of the window's. */
  resize(w: number, h: number, ratio: number) {
    this.camera.aspect = w / h
    this.high = h
    this.cockpit.shape(w, h)
    this.ratio = ratio
    this.sky.ratio(ratio)
    this.lens(this.fov)
  }
  set shadows(on: boolean) { this.sun.castShadow = on }
  private high = 1
  private lens(least: number) {
    this.fov = least
    // A narrow window needs a wider view to keep the edges in sight.
    this.camera.fov = Math.min(95, Math.max(least, 2 * Math.atan(1.02 / this.camera.aspect) * 180 / Math.PI))
    this.camera.updateProjectionMatrix()
    this.particles.resize(this.high * this.ratio, this.camera.fov)
  }

  watch(v: View) { this.view = v }

  /** The line from the camera through the pointer, as the rules see it. */
  sight(ndc: THREE.Vector2): Sight {
    const c = this.camera.position
    const d = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(c)
    return { from: { x: c.x, y: c.y, z: -c.z }, dir: { x: d.x, y: d.y, z: -d.z } }
  }

  begin(from: Star, to: Star) {
    for (const s of [this.target, this.origin]) if (s) { this.scene.remove(s); s.dispose() }
    this.target = new StarBall(to.hue)
    this.origin = new StarBall(from.hue)
    this.target.userData.size = 58 * to.size
    this.origin.scale.setScalar(26 * from.size)
    this.origin.position.set(0, 6, 420)
    this.origin.visible = false
    this.scene.add(this.target, this.origin)
    this.scene.background = this.sky.paint(to.hue)
    this.cockpit.headFor(starColor(to.hue))
    this.sun.color.copy(starColor(to.hue)).lerp(new THREE.Color(0xffffff), 0.55)
    for (const r of this.rocks.values()) this.retire(r)
    this.rocks.clear()
    for (const p of this.pickups.values()) this.scene.remove(p)
    this.pickups.clear()
    for (const c of this.crystals.values()) this.scene.remove(c)
    this.crystals.clear()
    this.puffs.wipe()
    this.particles.wipe()
    this.ending = 0
    this.at = 'chase'
    this.glide.k = 1
    this.inside = false
    this.shade = 0
    this.lens(LENS.chase)
    this.shake = 0
    this.novaAge = 9
    this.flash.intensity = 0
    this.pod.visible = false
  }

  /** Draws one frame with everything in it, so nothing has to be prepared in the middle of a flight. */
  warm(draw: () => void) {
    const powers = Object.values(this.models.powers).map(p => p.clone())
    this.scene.add(...powers)
    const spare: RockMesh[] = []
    for (let shape = 0; shape < this.models.rocks.length; shape++) {
      const { material, damage } = rockMaterial(this.models.rockColors[shape])
      const mesh = new THREE.Mesh(this.models.rocks[shape], material)
      this.scene.add(mesh)
      mesh.position.z = -30
      spare.push({ mesh, damage, age: 0, shape, iron: false })
    }
    const all = [this.ship, this.pod, this.saucer, this.shield, this.nova, this.origin!, this.cockpit]
    for (const o of all) o.visible = true
    this.shots.count = this.bolts.count = 1
    this.puffs.show()
    const extra = [this.newCrystal(), new THREE.Mesh(this.models.rocks[0], rockMaterial(new THREE.Color(), true).material)]
    this.scene.add(...extra)
    this.scene.traverse(o => { o.userData.culled = o.frustumCulled; o.frustumCulled = false })
    draw()
    this.scene.traverse(o => { o.frustumCulled = o.userData.culled as boolean })
    this.scene.remove(...powers, ...extra)
    for (const m of spare) this.retire(m)
  }

  private newCrystal(): THREE.Object3D {
    const o = new THREE.Group()
    const glow = new THREE.Sprite(this.halo)
    glow.scale.setScalar(4.2)
    o.add(this.models.crystal.clone(), glow)
    return o
  }

  /** Where the pointer asks the ship to be, from -1 to 1 each way. */
  aim(ndc: THREE.Vector2, f: Flight, reachX: number, reachY: number): { x: number; y: number } {
    if (rides(this.view)) return flyTowards(ndc, f.ship)
    const p = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(this.camera.position)
    const t = -this.camera.position.z / p.z
    const k = (v: number, r: number) => Math.max(-1, Math.min(1, v / r))
    return { x: k(this.camera.position.x + p.x * t, reachX), y: k(this.camera.position.y + p.y * t, reachY) }
  }

  cue(c: Cue, f: Flight) {
    const at = place(c.at)
    // From the pilot's seat, what happens to the ship is shown just ahead of the windscreen.
    if (this.inside && at.z === 0 && c.type !== 'lost') at.z = -5
    const drift = f.course.speed * 0.5
    const hot = new THREE.Color(2.6, 1.15, 0.35)
    switch (c.type) {
      case 'chip':
        this.particles.burst(at.setZ(at.z + RADIUS[c.size]), 9, 8, hot, 0.35, 0.4, drift)
        break
      case 'break': {
        const r = RADIUS[c.size]
        const dust = new THREE.Color(0.15, 0.13, 0.11)
        this.particles.burst(at, Math.round(14 * r + 6), 6 + 5 * r, hot, 0.16 + 0.1 * r, 0.7, drift)
        this.puffs.puff(at, new THREE.Vector3(0, 0, drift), 1.5 * r, 0.75 + 0.25 * r, 0.75, dust)
        if (c.size !== 'small') this.puffs.puff(at, new THREE.Vector3(Math.random() * 4 - 2, Math.random() * 4 - 2, drift * 0.8), 2 * r, 1.3 + 0.3 * r, 0.12, dust)
        this.particles.debris(at, Math.round(9 * r + 5), 3 + 3 * r, 0.17 * r, drift)
        this.light(at, 0xff9a50, 60 * r)
        if (c.at.z < 40) this.shake = Math.max(this.shake, 0.08 * r)
        break
      }
      case 'clang':
        this.particles.burst(at, 14, 13, new THREE.Color(3, 2.4, 1.5), 0.2, 0.35, drift)
        break
      case 'fuel':
        this.particles.burst(at, 22, 8, new THREE.Color(0.15, 1.3, 0.4), 0.13, 0.55, 5)
        this.light(at, 0x40ff80, 40)
        break
      case 'saucerHit': this.particles.burst(at, 12, 9, new THREE.Color(2.5, 0.5, 1.3), 0.4, 0.4); break
      case 'saucerDown':
        this.particles.burst(at, 90, 20, new THREE.Color(2.8, 0.5, 1.4), 0.7, 1.1)
        this.particles.debris(at, 18, 12, 0.4, 8)
        for (let i = 0; i < 3; i++) this.puffs.puff(at, new THREE.Vector3().randomDirection().multiplyScalar(4), 3.4, 1.1 + i * 0.25, 1, new THREE.Color(0.1, 0.08, 0.1))
        this.light(at, 0xff5a9a, 300)
        this.shake = 0.35
        break
      case 'power': this.particles.burst(at, 26, 9, new THREE.Color(POWER_COLOR[c.power]), 0.13, 0.6, 6); break
      case 'nova': this.novaAge = 0; this.shake = 0.6; break
      case 'hurt': case 'shieldHit':
        this.particles.burst(at, 50, 12, c.type === 'hurt' ? new THREE.Color(3, 0.7, 0.3) : new THREE.Color(0.4, 2.4, 2.2), 0.4, 0.7, 4)
        this.light(at, c.type === 'hurt' ? 0xff5030 : 0x40ffe8, 80)
        this.shake = 0.7
        break
      case 'lost':
        // Out of fuel: the ship only goes dark.
        if (f.lostBy === 'fuel') break
        for (let i = 0; i < 5; i++) this.puffs.puff(at, new THREE.Vector3().randomDirection().multiplyScalar(3), 2.2 + Math.random() * 1.6, 1 + i * 0.3, 1, new THREE.Color(0.09, 0.08, 0.08))
        this.particles.burst(at, 220, 17, new THREE.Color(3, 1.1, 0.35), 0.8, 1.6)
        this.particles.debris(at, 40, 13, 0.3, 3)
        this.light(at, 0xffa050, 400)
        this.shake = 1.1
        break
    }
  }

  private light(at: THREE.Vector3, color: number, power: number) {
    this.flash.position.copy(at)
    this.flash.color.set(color)
    this.flash.intensity = Math.max(this.flash.intensity, power)
  }

  private take(r: Rock): RockMesh {
    const i = this.spare.findIndex(m => m.shape === r.shape && m.iron === r.iron)
    let m = i >= 0 ? this.spare.splice(i, 1)[0] : null
    if (!m) {
      const { material, damage } = rockMaterial(this.models.rockColors[r.shape], r.iron)
      m = { mesh: new THREE.Mesh(this.models.rocks[r.shape], material), damage, age: 0, shape: r.shape, iron: r.iron }
      m.mesh.castShadow = m.mesh.receiveShadow = true
      this.scene.add(m.mesh)
    }
    m.age = r.pos.z > FAR * 0.8 ? 0 : 1
    m.mesh.visible = true
    this.rocks.set(r.id, m)
    return m
  }
  private retire(m: RockMesh) { m.mesh.visible = false; this.spare.push(m) }

  /** Draws the flight as it is now. `dt` is 0 while paused. */
  update(f: Flight, dt: number) {
    this.time += dt
    const over = f.phase !== 'flying'
    if (over) this.ending += dt
    const pos = new THREE.Vector3(f.ship.x, f.ship.y, 0)

    // Once the ship is lost the rocks drift on; the rules have stopped moving them.
    const coast = over ? this.ending * f.course.speed * (f.phase === 'lost' ? 0.35 : 1) : 0
    const seen = new Set<number>()
    for (const r of f.rocks) {
      if (r.hp <= 0) continue
      seen.add(r.id)
      const m = this.rocks.get(r.id) ?? this.take(r)
      m.age = Math.min(1, m.age + dt * 2)
      m.mesh.position.set(r.pos.x, r.pos.y, -r.pos.z + coast)
      m.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(r.axis.x, r.axis.y, r.axis.z), r.turn + this.ending * r.spin)
      m.mesh.scale.setScalar(RADIUS[r.size] * smooth(m.age))
      m.damage.value = 1 - r.hp / TOUGH[r.size]
    }
    for (const [id, m] of this.rocks) if (!seen.has(id)) { this.rocks.delete(id); this.retire(m) }

    for (const p of f.pickups) {
      let o = this.pickups.get(p.id)
      if (!o) { o = this.models.powers[p.power].clone(); this.pickups.set(p.id, o); this.scene.add(o) }
      o.position.set(p.pos.x, p.pos.y, -p.pos.z + coast)
      o.rotation.set(0, Math.sin(this.time * 1.8) * 0.6, 0)
      o.scale.setScalar(1.25 + 0.06 * Math.sin(this.time * 6))
    }
    for (const [id, o] of this.pickups) if (!f.pickups.some(p => p.id === id)) { this.pickups.delete(id); this.scene.remove(o) }

    for (const c of f.crystals) {
      let o = this.crystals.get(c.id)
      if (!o) { o = this.newCrystal(); this.crystals.set(c.id, o); this.scene.add(o) }
      o.position.set(c.pos.x, c.pos.y, -c.pos.z + coast)
      o.children[0].rotation.set(0.3, this.time * 1.7 + c.id, 0.2)
    }
    this.halo.opacity = 0.42 + 0.14 * Math.sin(this.time * 5)
    for (const [id, o] of this.crystals) if (!f.crystals.some(c => c.id === id)) { this.crystals.delete(id); this.scene.remove(o) }

    this.fill(this.shots, over || f.time < OPENING_S ? [] : f.shots)
    this.fill(this.bolts, over ? [] : f.bolts)

    this.saucer.visible = f.saucer !== null
    if (f.saucer) {
      this.saucer.position.copy(place(f.saucer.pos))
      this.saucer.rotation.set(0.32, this.time * 1.6, Math.sin(this.time * 1.7) * 0.2)
    }

    this.particles.tick(dt)
    this.puffs.tick(dt)
    this.flash.intensity *= Math.exp(-9 * dt)
    this.shake *= Math.exp(-4.5 * dt)
    this.novaAge += dt
    this.nova.visible = this.novaAge < 0.8
    this.nova.position.copy(pos).setZ(this.inside ? -14 : 0)
    this.nova.scale.setScalar(1 + NOVA_REACH * smooth(this.novaAge / 0.8))
    this.nova.material.uniforms.uAlpha.value = 1.6 * (1 - this.novaAge / 0.8)

    this.moveDust(f.course.speed * (f.phase === 'lost' ? 0.25 : f.phase === 'arrived' ? 1 + this.ending * 1.5 : 1), dt)
    this.moveShip(f, pos, over)
    this.moveStar(f, dt)
    this.moveCamera(f, pos, dt)
    this.cockpit.visible = this.inside
    if (this.inside) this.ship.visible = this.shield.visible = false
    if (this.cockpit.visible) this.cockpit.update(f, dt, this.time)
    else this.cockpit.lamp.intensity = 0
  }

  private fill(mesh: THREE.InstancedMesh, list: Flight['shots']) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), ahead = new THREE.Vector3(0, 0, -1)
    mesh.count = Math.min(SHOTS, list.length)
    for (let i = 0; i < mesh.count; i++) {
      const s = list[i]
      q.setFromUnitVectors(ahead, new THREE.Vector3(s.vel.x, s.vel.y, -s.vel.z).normalize())
      mesh.setMatrixAt(i, m.compose(place(s.pos), q, one))
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  private moveDust(speed: number, dt: number) {
    const a = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute
    const len = 0.35 + speed * 0.035
    this.dustAt.forEach((p, i) => {
      p.z += speed * 1.5 * dt
      if (p.z > 14) p.set((Math.random() - 0.5) * 70, (Math.random() - 0.5) * 44, -156)
      a.setXYZ(i * 2, p.x, p.y, p.z)
      a.setXYZ(i * 2 + 1, p.x, p.y, p.z - len)
    })
    a.needsUpdate = true
  }

  private moveShip(f: Flight, pos: THREE.Vector3, over: boolean) {
    const s = f.ship
    const t = this.ending
    const dark = f.lostBy === 'fuel'
    this.ship.visible = (f.phase !== 'lost' || dark) && !(f.safe > 0 && f.time > 1.5 && !over && Math.floor(f.time * 11) % 2 === 0)
    this.ship.position.copy(pos)
    this.ship.rotation.set(s.vy * 0.022, -s.vx * 0.016, -s.vx * 0.042)
    if (f.phase === 'arrived') {
      this.ship.position.multiplyScalar(1 - smooth(t / 2)).setZ(-smooth((t - PARTING_S) / 3) * 85)
      this.ship.rotation.set(0, 0, 0)
    }
    if (dark) {
      this.ship.position.z = -t * 1.6
      this.ship.rotation.set(t * 0.12, t * 0.07, t * 0.3)
    }
    // The engines cough when the tank is nearly empty.
    const cough = f.fuel < 0.15 && !over ? 0.35 + 0.65 * Math.abs(Math.sin(this.time * 23) * Math.sin(this.time * 7)) : 1
    for (const fl of this.flames) fl.visible = !dark
    for (const fl of this.flames) fl.tick(this.time, f.phase === 'arrived' ? 1 + smooth(t - PARTING_S + 0.4) : cough * (1 + s.vy * 0.01))
    this.shield.visible = f.shield && !over
    this.shield.position.copy(pos)
    for (const [i, l] of this.sights.entries()) {
      // With a pointer, its crosshair shows where the shots go.
      l.visible = !over && !f.controls.sight
      ;(l.material as THREE.LineBasicMaterial).color.set(f.locked ? 0xffcf7a : 0x7cf5e6)
      const k = rides(this.view) ? 1 : i ? 0.35 : 0.6
      l.position.x += (pos.x - l.position.x) * k
      l.position.y += (pos.y - l.position.y) * k
    }
    // The escape pod drops out of the blast, turns round and heads for the star it came from.
    this.pod.visible = f.phase === 'lost' && t > 0.35
    if (this.pod.visible) {
      const k = t - 0.35
      const go = Math.max(0, k - 1.1)
      const turn = smooth((k - 0.35) / 1.1)
      this.pod.position.set(pos.x * (1 - turn) + 2.6 * turn, pos.y * (1 - turn) - Math.sin(Math.min(1, k) * Math.PI) * 0.8 + go * 0.9, go * go * 9 + go * 3)
      this.pod.rotation.set(0, Math.PI * turn, Math.sin(k * 2.2) * 0.5 * (1 - turn))
      this.podFlame.tick(this.time, 0.25 + turn * 1.3)
    }
  }

  private moveStar(f: Flight, dt: number) {
    if (!this.target || !this.origin) return
    this.target.tick(dt)
    this.origin.tick(dt)
    const p = f.progress
    // Slow to grow at first, then filling the view.
    const far = 1500 * Math.pow(1 - p, 1.35) + 190 - (f.phase === 'arrived' ? smooth(this.ending / ENDING_S.arrived) * 95 : 0)
    this.target.position.set(0, 10 + 22 * (1 - p), -far)
    this.target.scale.setScalar(this.target.userData.size as number)
    // Less glare up close, so its surface can be seen.
    this.target.bright.value = 1.15 - 0.5 * p
    // Light falls from above and to one side, so everything has a bright side and a dark side.
    this.sun.target.position.set(f.ship.x, f.ship.y, -2)
    this.sun.position.set(f.ship.x + 26, f.ship.y + 30, 6)
    this.sun.intensity = 4.2 + p * 0.8
  }

  private moveCamera(f: Flight, pos: THREE.Vector3, dt: number) {
    const c = this.camera
    const t = this.ending
    const lost = f.phase === 'lost'
    const jolt = this.shake
    // From outside at first, then the player's own view, and outside again for the ending.
    const next = f.phase === 'flying' && f.time > OPENING_S ? this.view : 'chase'
    const g = this.glide
    if (next !== this.at) {
      Object.assign(g, { pos: c.position.clone().sub(pos), turn: c.quaternion.clone(), fov: this.fov, inside: this.inside, k: calm.matches ? 1 : 0 })
      this.at = next
    }
    g.k = Math.min(1, g.k + dt / (lost ? 0.8 : GLIDE_S))
    c.position.set(pos.x * 0.34 + Math.sin(this.time * 71) * jolt * 0.35, pos.y * 0.34 + 1.75 + Math.cos(this.time * 83) * jolt * 0.35, 10.2)
    // After a crash the camera turns to watch the pod go home.
    const yaw = lost ? smooth((t - 1.0) / 1.9) * Math.PI : 0
    const ahead = new THREE.Vector3(pos.x * 0.46 - c.position.x, pos.y * 0.46 + 0.7 - c.position.y, -42).normalize()
    ahead.applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw)
    c.up.set(Math.sin(f.ship.vx * (f.phase === 'flying' ? 0.0035 : 0)), 1, 0)
    c.lookAt(c.position.clone().add(ahead))
    if (this.at === 'chase' && !calm.matches) {
      // The opening looks at the ship from one side, and swings round behind it.
      const wide = 1 - smooth(f.time / (OPENING_S + (this.view === 'chase' ? GLIDE_S : 0.7)))
      if (wide > 0) {
        c.position.add(new THREE.Vector3(5.5, 0.9, -4.5).multiplyScalar(wide))
        const look = new THREE.Matrix4().lookAt(c.position, pos.clone().add(new THREE.Vector3(0, 0.6, -3)), new THREE.Vector3(0, 1, 0))
        c.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(look), wide)
      }
    }
    if (this.at !== 'chase') this.sit(f, this.at)
    const k = smooth(g.k)
    if (g.k < 1) {
      c.position.lerpVectors(pos.clone().add(g.pos), c.position, k)
      c.quaternion.slerpQuaternions(g.turn, c.quaternion, k)
      // Over the tail, not through it.
      if (g.inside || this.at === 'cockpit') c.position.y += Math.sin(Math.PI * k) * 1.1
    }
    const fov = THREE.MathUtils.lerp(g.fov, LENS[this.at], k)
    if (fov !== this.fov) this.lens(fov)
    // The hull gives way to the cockpit in the moment the canopy darkens the view.
    this.inside = !lost && (this.at === 'cockpit' ? k > CANOPY || g.inside : g.inside && k < 1 - CANOPY)
    const door = this.at === 'cockpit' ? (g.inside ? 9 : CANOPY) : g.inside && !lost ? 1 - CANOPY : 9
    this.shade = g.k < 1 ? Math.max(0, 1 - Math.abs(k - door) / 0.05) : 0
    this.origin!.visible = lost
    this.sky.position.copy(c.position)
    if (this.inside) {
      const seat = this.seat(f, 'cockpit')
      this.cockpit.position.copy(seat.at)
      this.cockpit.quaternion.copy(seat.turn)
      // On a phone the pilot leans in, so the window fills more of the screen.
      const near = this.cockpit.lean
      this.cockpit.translateY(near.y).translateZ(near.z)
      // The seat lags a little behind the ship, and the hull hums.
      const move = calm.matches ? 0 : 1
      this.cockpit.translateX(-f.ship.vx * 0.0011 * move + Math.sin(this.time * 71) * this.shake * 0.02 * move)
      this.cockpit.translateY(-f.ship.vy * 0.0011 * k + (Math.sin(this.time * 97) * 0.0007 + Math.cos(this.time * 83) * this.shake * 0.02) * move)
    }
    this.cockpit.updateMatrixWorld()
    this.cockpit.lamp.position.set(0, -0.15, -0.45).applyMatrix4(this.cockpit.matrixWorld)
  }

  /** Puts the camera on the ship. */
  private sit(f: Flight, view: 'cockpit' | 'ride') {
    const { at, turn } = this.seat(f, view)
    this.camera.position.copy(at)
    this.camera.quaternion.copy(turn)
  }

  private seat(f: Flight, view: 'cockpit' | 'ride') {
    const move = calm.matches ? 0.25 : 1
    const jolt = this.shake * 0.22 * move
    const s = f.phase === 'flying' ? f.ship : { x: this.ship.position.x, y: this.ship.position.y, vx: 0, vy: 0 }
    const at = new THREE.Vector3(s.x + Math.sin(this.time * 71) * jolt, s.y + Math.cos(this.time * 83) * jolt, 0).add(SEAT[view])
    // It banks into a turn, and looks a little the way it is going. The sights stay true.
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.vy * 0.005 * move - (view === 'ride' ? 0.05 : 0), -s.vx * 0.004 * move, -s.vx * 0.013 * move, 'YXZ'))
    return { at, turn }
  }
}
