import * as THREE from 'three'
import { NOISE } from './glsl'

const sphere = new THREE.SphereGeometry(1, 96, 64)
const plane = new THREE.PlaneGeometry(2, 2)

/** The colours of real stars, from cool red to hot blue. */
const HEAT: [number, THREE.Color][] = [
  [0.015, new THREE.Color(1, 0.2, 0.06)], [0.06, new THREE.Color(1, 0.4, 0.11)], [0.12, new THREE.Color(1, 0.6, 0.2)],
  [0.56, new THREE.Color(0.36, 0.6, 1)], [0.62, new THREE.Color(0.16, 0.32, 1)],
]
export function starColor(hue: number): THREE.Color {
  return HEAT.reduce((a, b) => (Math.abs(b[0] - hue) < Math.abs(a[0] - hue) ? b : a))[1].clone()
}

/** A burning star of radius 1: a moving surface, and a corona that always faces the camera. */
export class StarBall extends THREE.Group {
  readonly time = { value: Math.random() * 50 }
  readonly bright = { value: 1 }
  /** How strong the glow around it is. */
  readonly glow = { value: 1 }
  constructor(hue: number) {
    super()
    const color = { value: starColor(hue) }
    const surface = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uColor: color, uBright: this.bright },
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uBright; varying vec3 vP; varying vec3 vN; varying vec3 vV; ${NOISE}
        void main() {
          // Boiling cells of gas, small against the star, with slower swirls beneath them.
          vec3 flow = vP + 0.09 * vec3(fbm(vP * 3.0 + uTime * 0.03), fbm(vP * 3.0 + 7.0 - uTime * 0.025), fbm(vP * 3.0 + 15.0));
          float grain = fbm(flow * 22.0 + uTime * 0.12);
          float swirl = fbm(flow * 5.0 - uTime * 0.03);
          float heat = 0.62 + 0.75 * (grain - 0.45) + 0.6 * (swirl - 0.45);
          // A few small dark spots, and bright threads around them.
          float field = fbm(vP * 3.2 + 40.0 + uTime * 0.006);
          heat *= 1.0 - 0.75 * smoothstep(0.7, 0.78, field);
          heat += 0.35 * smoothstep(0.6, 0.68, field) * (1.0 - smoothstep(0.68, 0.74, field)) * grain;
          // The edge of a star is dimmer and redder than its middle.
          float mu = max(dot(normalize(vN), normalize(vV)), 0.0);
          vec3 limb = pow(vec3(mu), vec3(0.35, 0.6, 0.85));
          vec3 c = mix(uColor * uColor, mix(uColor, vec3(1.0, 0.95, 0.88), 0.14), clamp(heat, 0.0, 1.0)) * (0.25 + 1.35 * heat) * (0.22 + 0.78 * limb);
          gl_FragColor = vec4(c * uBright, 1.0);
        }`,
    })
    const corona = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uColor: color, uBright: this.bright, uGlow: this.glow },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv2;
        void main() { vUv2 = position.xy * 4.0; float s = length(modelMatrix[0].xyz); vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * 4.0 * s; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uBright; uniform float uGlow; varying vec2 vUv2; ${NOISE}
        void main() {
          float r = length(vUv2);
          if (r > 4.0) discard;
          vec2 d = vUv2 / max(r, 0.001);
          float streams = 0.45 + 0.9 * fbm(vec3(d * 3.4, uTime * 0.05 - r * 0.22)) * fbm(vec3(d * 9.0, uTime * 0.03)) * 2.0;
          float outside = smoothstep(0.93, 1.0, r);
          float glow = outside * (exp(-(r - 1.0) * 9.0) * 0.9 + exp(-(r - 1.0) * 2.4) * 0.3 * streams) + 0.05 * exp(-max(r - 1.0, 0.0) * 1.1);
          glow *= smoothstep(4.0, 2.4, r);
          gl_FragColor = vec4(uColor * glow * 1.05 * uBright * uGlow, 1.0);
        }`,
    })
    const halo = new THREE.Mesh(plane, corona)
    halo.frustumCulled = false
    this.add(new THREE.Mesh(sphere, surface), halo)
  }
  tick(dt: number) { this.time.value += dt }
  dispose() { for (const m of this.children) ((m as THREE.Mesh).material as THREE.Material).dispose() }
}

/** Deep space: a faint nebula and thousands of fixed stars, always centred on the camera. */
export class Sky extends THREE.Group {
  private dots = { value: 1 }
  private readonly tint = { value: new THREE.Color() }
  private readonly nebula = new THREE.Scene()
  // The nebula is slow to work out, so it is painted once per flight and then reused.
  private readonly painted = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType })
  private readonly eye = new THREE.CubeCamera(1, 1000, this.painted)
  constructor(private renderer: THREE.WebGLRenderer) {
    super()
    const nebula = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uTint: this.tint },
      vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uTint; varying vec3 vP; ${NOISE}
        void main() {
          vec3 p = normalize(vP);
          // The plane of the galaxy: a pale band cut by lanes of dark dust.
          float high = dot(p, normalize(vec3(0.35, 0.86, 0.36)));
          float band = exp(-high * high * 9.0);
          float cloud = fbm(p * 3.0 + fbm(p * 5.0) * 0.9);
          float dust = smoothstep(0.4, 0.68, fbm(p * 6.5 + 20.0 + cloud));
          vec3 c = vec3(0.0012, 0.0014, 0.0026);
          c += mix(vec3(0.03, 0.027, 0.026), vec3(0.018, 0.024, 0.04), cloud) * band * (0.25 + cloud) * (1.0 - 0.88 * dust);
          // One thin nebula, lit by the star ahead.
          float gas = smoothstep(0.5, 0.86, fbm(p * 2.2 + 3.0 * fbm(p * 1.7 + 9.0)));
          float wisps = pow(1.0 - abs(2.0 * fbm(p * 7.0 + cloud * 2.0) - 1.0), 3.0);
          c += uTint * gas * (0.012 + 0.035 * wisps);
          // A little noise hides the bands in such dark colours.
          c += (hash3(p * 700.0) - 0.5) * 0.0012;
          gl_FragColor = vec4(max(c, 0.0), 1.0);
        }`,
    }))
    this.nebula.add(nebula)
    const n = 9000
    const at = new Float32Array(n * 3), color = new Float32Array(n * 3), size = new Float32Array(n)
    const c = new THREE.Color()
    const plane = new THREE.Vector3(0.35, 0.86, 0.36).normalize()
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection()
      // Half of them crowd towards the plane of the galaxy.
      if (i % 2) v.addScaledVector(plane, -v.dot(plane) * (0.65 + 0.35 * Math.random())).normalize()
      v.multiplyScalar(850)
      v.toArray(at, i * 3)
      const mag = Math.pow(Math.random(), 14)
      c.setHSL(Math.random() < 0.4 ? 0.08 : 0.6, 0.55 * Math.random(), 0.8).multiplyScalar(0.05 + 0.3 * Math.random() ** 3 + mag * 1.6)
      c.toArray(color, i * 3)
      size[i] = 1.05 + mag * 2
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(at, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uRatio: this.dots },
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uRatio; varying vec3 vC;
        // Drawn at the very back, so everything else hides them.
        void main() { vC = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.999999; gl_PointSize = aSize * uRatio; }`,
      fragmentShader: `varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * smoothstep(0.5, 0.1, d), 1.0); }`,
    }))
    points.renderOrder = -2
    points.frustumCulled = nebula.frustumCulled = false
    this.add(points)
  }
  /** How many pixels are drawn for each one of the window's. */
  ratio(r: number) { this.dots.value = r }

  /** Paints the nebula in this hue and returns it, to use as a scene's background. */
  paint(hue: number): THREE.Texture {
    this.tint.value.copy(starColor(hue))
    const tone = this.renderer.toneMapping
    this.renderer.toneMapping = THREE.NoToneMapping
    this.eye.update(this.renderer, this.nebula)
    this.renderer.toneMapping = tone
    return this.painted.texture
  }
}
