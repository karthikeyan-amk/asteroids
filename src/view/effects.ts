import * as THREE from 'three'
import { NOISE } from './glsl'

const MAX = 1400
const CHUNKS = 160

/** Sparks and flying pieces, in fixed pools so nothing is created during a flight. */
export class Particles extends THREE.Group {
  private at = new Float32Array(MAX * 3)
  private vel = new Float32Array(MAX * 3)
  private color = new Float32Array(MAX * 3)
  private look = new Float32Array(MAX * 2)
  private life = new Float32Array(MAX)
  private full = new Float32Array(MAX)
  private next = 0
  private points: THREE.Points
  private chunks: THREE.InstancedMesh
  private chunk = Array.from({ length: CHUNKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), s: 0, life: 0, spin: 0 }))
  private nextChunk = 0

  constructor() {
    super()
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3))
    g.setAttribute('aLook', new THREE.BufferAttribute(this.look, 2))
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute vec3 aColor; attribute vec2 aLook; uniform float uScale; varying vec3 vC;
        void main() { vC = aColor * aLook.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aLook.y > 0.0 ? min(aLook.x * uScale / max(-mv.z, 0.5), 90.0) : 0.0; }`,
      fragmentShader: `varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - d, 0.0), 2.2); gl_FragColor = vec4(vC * a, 1.0); }`,
    }))
    this.chunks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.8, 0), new THREE.MeshStandardMaterial({ color: 0x3a332d, roughness: 0.9, flatShading: true }), CHUNKS)
    this.points.frustumCulled = this.chunks.frustumCulled = false
    this.add(this.points, this.chunks)
  }

  resize(height: number, fov: number) { (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = height / (2 * Math.tan(fov * Math.PI / 360)) }

  spark(p: THREE.Vector3, v: THREE.Vector3, color: THREE.Color, size: number, life: number) {
    const i = this.next
    this.next = (i + 1) % MAX
    p.toArray(this.at, i * 3)
    v.toArray(this.vel, i * 3)
    color.toArray(this.color, i * 3)
    this.look[i * 2] = size
    this.life[i] = this.full[i] = life
  }

  burst(p: THREE.Vector3, n: number, speed: number, color: THREE.Color, size: number, life: number, drift = 0) {
    const v = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar(speed * (0.15 + 0.85 * Math.random()))
      v.z += drift
      this.spark(p, v, color, size * (0.5 + Math.random()), life * (0.4 + 0.6 * Math.random()))
    }
  }

  debris(p: THREE.Vector3, n: number, speed: number, size: number, drift: number) {
    for (let i = 0; i < n; i++) {
      const c = this.chunk[this.nextChunk]
      this.nextChunk = (this.nextChunk + 1) % CHUNKS
      c.v.randomDirection().multiplyScalar(speed * (0.3 + 0.7 * Math.random()))
      c.p.copy(p).addScaledVector(c.v, 0.05)
      c.v.z += drift
      c.r.set(Math.random() * 6, Math.random() * 6, 0)
      c.s = size * (0.4 + 0.6 * Math.random())
      c.spin = (Math.random() - 0.5) * 14
      c.life = 1.2
    }
  }

  tick(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.look[i * 2 + 1] = 0; continue }
      this.life[i] -= dt
      const k = Math.max(0, this.life[i] / this.full[i])
      this.look[i * 2 + 1] = k * k
      for (let a = 0; a < 3; a++) this.at[i * 3 + a] += this.vel[i * 3 + a] * dt
    }
    for (const name of ['position', 'aColor', 'aLook']) this.points.geometry.getAttribute(name).needsUpdate = true
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3()
    this.chunk.forEach((c, i) => {
      c.life -= dt
      c.p.addScaledVector(c.v, dt)
      c.r.x += c.spin * dt
      c.r.y += c.spin * 0.7 * dt
      this.chunks.setMatrixAt(i, m.compose(c.p, q.setFromEuler(c.r), s.setScalar(c.life > 0 ? c.s * Math.min(1, c.life * 2) : 0)))
    })
    this.chunks.instanceMatrix.needsUpdate = true
  }

  wipe() { this.life.fill(0); for (const c of this.chunk) c.life = 0 }
}

/** An engine flame that points along +Z, away from the nose. */
export class Flame extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor(color: THREE.ColorRepresentation, radius: number, readonly length: number) {
    const g = new THREE.ConeGeometry(radius, 1, 16, 8, true)
    g.translate(0, 0.5, 0)
    g.rotateX(Math.PI / 2)
    super(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } },
      vertexShader: `varying float vZ; varying vec3 vP; void main() { vZ = position.z; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying float vZ; varying vec3 vP; ${NOISE}
        void main() { float n = vnoise(vec3(vP.xy * 26.0, vZ * 5.0 - uTime * 16.0)); float a = pow(1.0 - vZ, 1.7) * (0.55 + 0.75 * n);
          gl_FragColor = vec4(mix(uColor, vec3(1.0), pow(1.0 - vZ, 8.0) * 0.4) * a * 0.95, 1.0); }`,
    }))
  }
  tick(time: number, power: number) {
    this.material.uniforms.uTime.value = time
    this.scale.set(1, 1, this.length * power * (0.92 + 0.08 * Math.sin(time * 61)))
  }
}

/** A see-through ball that is bright at its rim. Used for the shield and the nova. */
export function bubble(color: THREE.ColorRepresentation): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec3 vN; varying vec3 vV; void main() { float e = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uColor * (pow(e, 4.0) * 0.55 + 0.015) * uAlpha, 1.0); }`,
  }))
}

const PUFFS = 26

/** Balls of fire and dust, drawn as soft noise that always faces the camera. */
export class Puffs extends THREE.Group {
  private list: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; v: THREE.Vector3; age: number; life: number; size: number }[] = []
  private next = 0
  constructor() {
    super()
    const plane = new THREE.PlaneGeometry(2, 2)
    for (let i = 0; i < PUFFS; i++) {
      const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { uAge: { value: 0 }, uSeed: { value: 0 }, uFire: { value: 0 }, uDust: { value: new THREE.Color(0.1, 0.09, 0.08) } },
        vertexShader: `varying vec2 vQ; void main() { vQ = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uAge; uniform float uSeed; uniform float uFire; uniform vec3 uDust; varying vec2 vQ; ${NOISE}
          void main() {
            float r = length(vQ);
            if (r > 1.0) discard;
            vec3 p = vec3(vQ * 1.9, sqrt(1.0 - r * r) * 1.2 + uSeed);
            float n = fbm(p * 1.6 + fbm(p * 2.7 - uAge * 0.8) * 1.7);
            float body = smoothstep(0.0, 0.55, n * 1.5 - r * 0.95 + 0.12) * (1.0 - smoothstep(0.55, 1.0, uAge)) * smoothstep(1.0, 0.7, r);
            float heat = clamp(uFire * (1.25 - uAge * 2.3) + (n - 0.5) * 1.1 - r * 0.45, 0.0, 1.0);
            vec3 fire = mix(vec3(0.7, 0.06, 0.01), mix(vec3(2.4, 0.75, 0.12), vec3(3.4, 2.5, 1.4), smoothstep(0.55, 1.0, heat)), smoothstep(0.08, 0.55, heat)) * heat * 1.7;
            float light = 0.45 + 0.8 * n + 0.35 * vQ.y;
            gl_FragColor = vec4((uDust * light + fire) * body, body * 0.85);
          }`,
      }))
      mesh.visible = mesh.frustumCulled = false
      this.list.push({ mesh, v: new THREE.Vector3(), age: 1, life: 1, size: 1 })
      this.add(mesh)
    }
  }
  /** `fire` is 0 for plain dust and 1 for a full fireball. */
  puff(at: THREE.Vector3, v: THREE.Vector3, size: number, life: number, fire: number, dust: THREE.Color) {
    const p = this.list[this.next]
    this.next = (this.next + 1) % PUFFS
    p.mesh.position.copy(at)
    p.v.copy(v)
    p.age = 0
    p.life = life
    p.size = size
    p.mesh.material.uniforms.uSeed.value = Math.random() * 90
    p.mesh.material.uniforms.uFire.value = fire
    p.mesh.material.uniforms.uDust.value.copy(dust)
  }
  tick(dt: number) {
    for (const p of this.list) {
      p.age += dt
      const k = p.age / p.life
      p.mesh.visible = k < 1
      if (k >= 1) continue
      p.mesh.position.addScaledVector(p.v, dt)
      p.mesh.scale.setScalar(p.size * (0.35 + 0.95 * (1 - Math.pow(1 - k, 3))))
      p.mesh.material.uniforms.uAge.value = k
    }
  }
  wipe() { for (const p of this.list) p.age = p.life }
  /** Shows them all at once, to prepare their shader. */
  show() { for (const p of this.list) p.mesh.visible = true }
}

/** Adds fine relief to a material by bending its normals. `HEIGHT` is GLSL that turns `q` into a height. */
const relief = (height: string, strength: string) => ({
  head: `uniform mat3 normalMatrix; float relief(vec3 q) { return ${height}; }`,
  body: `#include <normal_fragment_maps>
    { float e = 0.012; float h0 = relief(vRock);
      vec3 g = vec3(relief(vRock + vec3(e, 0.0, 0.0)), relief(vRock + vec3(0.0, e, 0.0)), relief(vRock + vec3(0.0, 0.0, e))) - h0;
      g = normalMatrix * (g / e) / length(normalMatrix[0]);
      normal = normalize(normal - (g - dot(g, normal) * normal) * ${strength}); }`,
})

/**
 * Stone, or iron, with fine relief worked out in the shader. Stone shows glowing cracks as `damage`
 * goes from 0 to 1.
 */
export function rockMaterial(color: THREE.Color, iron = false): { material: THREE.MeshStandardMaterial; damage: { value: number } } {
  const damage = { value: 0 }
  const material = new THREE.MeshStandardMaterial(iron
    ? { color: 0x6d737c, roughness: 0.4, metalness: 0.95, envMapIntensity: 2.6 }
    : { color, roughness: 0.96, metalness: 0.02 })
  const r = iron
    ? relief('fbm(q * 5.0) * 0.5 - 0.35 * smoothstep(0.5, 0.75, vnoise(q * 6.5))', '0.24')
    : relief('fbm(q * 7.0) * 0.5 + 0.1 * vnoise(q * 34.0) - 0.3 * smoothstep(0.62, 0.86, vnoise(q * 11.0))', '0.22')
  material.onBeforeCompile = s => {
    s.uniforms.uDamage = damage
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uDamage; varying vec3 vRock; ${NOISE} ${r.head}
        vec3 cell(vec3 p) { return vec3(hash3(p), hash3(p + 19.1), hash3(p + 47.7)); }
        // How far p is from the nearest crack: the edges between scattered cells.
        float crack(vec3 p) {
          vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 o = vec3(float(x), float(y), float(z)); vec3 d = o + cell(i + o) - f; float l = length(d);
            if (l < a) { b = a; a = l; } else if (l < b) b = l;
          }
          return b - a;
        }`)
      .replace('#include <normal_fragment_maps>', r.body)
      .replace('#include <color_fragment>', iron ? `#include <color_fragment>
        { float rust = smoothstep(0.5, 0.72, fbm(vRock * 3.5 + 8.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.075, 0.03), rust * 0.85); }`
        : `#include <color_fragment>
        { float big = fbm(vRock * 2.2 + 5.0), fine = fbm(vRock * 13.0);
          diffuseColor.rgb *= (0.5 + 0.8 * big) * (0.6 + 0.8 * fine);
          // Pale dust settles in patches, and hollows stay dark.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.27, 0.23), 0.4 * smoothstep(0.52, 0.72, fbm(vRock * 4.0 + 13.0)));
          diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.72, 1.02, length(vRock)); }`)
      .replace('#include <roughnessmap_fragment>', iron ? `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.3, 0.9, smoothstep(0.45, 0.75, fbm(vRock * 3.5 + 8.0)));` : '#include <roughnessmap_fragment>')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uDamage > 0.0) {
          float c = crack(vRock * 1.55 + 0.5 * vec3(fbm(vRock * 3.0), fbm(vRock * 3.0 + 7.0), fbm(vRock * 3.0 + 14.0)));
          float where = smoothstep(0.62 - 0.32 * uDamage, 0.8 - 0.3 * uDamage, fbm(vRock * 1.7 + 3.0) + 0.12);
          float w = (0.012 + 0.03 * uDamage) * (0.4 + 1.2 * vnoise(vRock * 8.0));
          float core = smoothstep(w, 0.0, c) * where, warm = smoothstep(w * 7.0, 0.0, c) * where;
          diffuseColor.rgb *= 1.0 - 0.7 * warm;
          totalEmissiveRadiance += vec3(3.6, 1.0, 0.16) * core + vec3(0.5, 0.07, 0.01) * warm * warm;
        }`)
  }
  material.customProgramCacheKey = () => (iron ? 'iron' : 'rock')
  return { material, damage }
}

/** Panel lines, worn patches and small differences between plates, for metal hulls. */
export function plate(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRock; ${NOISE}
        float seam(float v, float n) { float f = abs(fract(v * n) - 0.5); return smoothstep(0.5, 0.485, f); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float line = seam(vRock.z, 4.0) * seam(vRock.x + 0.03, 5.0 + 2.0 * floor(hash3(vec3(floor(vRock.z * 4.0), 1.0, 2.0)) * 2.0));
        float tone = hash3(vec3(floor(vRock.z * 4.0), floor(vRock.x * 5.0), 3.0));
        float worn = fbm(vRock * vec3(9.0, 9.0, 3.0));
        diffuseColor.rgb *= (0.82 + 0.26 * tone) * (0.72 + 0.5 * worn) * mix(0.25, 1.0, line);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + 0.4 * (worn - 0.45) + 0.12 * (tone - 0.5), 0.12, 1.0);`)
  }
  material.customProgramCacheKey = () => 'plate'
}
