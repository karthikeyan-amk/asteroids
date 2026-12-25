import type { Cue, Flight, V3 } from './game/flight'

/** What is going on, told to the sound once a frame. */
export interface Scene {
  at: 'menu' | 'flight' | 'paused' | 'ending'
  progress: number
  /** How fast the ship is moving sideways, from 0 to 1. */
  push: number
  /** Whether the player hears it from inside the cockpit. */
  inside: boolean
  storm: boolean
  danger: boolean
}

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** The chords of the music, as steps above the key: minor, then three brighter ones, for ever. */
const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]]
/** Broken rocks climb this scale as the combo grows. It fits every chord. */
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]
/** The lowest note for each colour of star. */
const KEYS = [45, 48, 50, 43, 41]
const STEP_S = 60 / 104 / 4
const STEPS = 32
/** Music is planned this far ahead, so a slow frame cannot break the beat. */
const AHEAD_S = 0.35
const LOUD = 0.55
const MUSIC = 0.5

/** Every sound is made in code with Web Audio, so there are no sound files. */
export class Sound {
  private ctx: BaseAudioContext | null = null
  private out!: GainNode
  /** Things outside the ship, which the canopy muffles. */
  private space!: BiquadFilterNode
  /** The ship's own signals, always clear. */
  private near!: GainNode
  private echo!: GainNode
  private music!: GainNode
  /** Turns the music down for a moment, so a big hit stands out. */
  private duck!: GainNode
  private grit!: Float32Array<ArrayBuffer>
  private noise!: AudioBuffer
  private engine!: GainNode
  private tone!: BiquadFilterNode
  private hums: OscillatorNode[] = []
  private bus!: AudioNode
  private pan = 0
  private key = KEYS[0]
  private scene: Scene = { at: 'menu', progress: 0, push: 0, inside: false, storm: false, danger: false }
  private step = 0
  private next = 0
  private isMuted = false
  private hasMusic = true
  /** Set only when sounds are rendered to a file, to say when the next one starts. */
  clock: number | null = null

  /** Browsers only allow sound after a click or a key press, so call this from one. */
  wake() {
    if (this.ctx) { if (this.ctx instanceof AudioContext) void this.ctx.resume(); return }
    try { this.build(new AudioContext()) } catch { /* play on without sound */ }
  }

  /** Silence while the window is hidden, when nothing is drawn and the game cannot steer the sound. */
  hidden(yes: boolean) {
    if (this.ctx instanceof AudioContext) void (yes ? this.ctx.suspend() : this.ctx.resume())
  }

  build(c: BaseAudioContext) {
    this.out = c.createGain()
    this.out.gain.value = this.isMuted ? 0 : LOUD
    const limit = c.createDynamicsCompressor()
    limit.threshold.value = -12
    limit.ratio.value = 12
    limit.attack.value = 0.002
    limit.release.value = 0.18
    this.out.connect(limit).connect(c.destination)

    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1

    // A wide, dark echo, as if the sky were a great hall.
    const hall = c.createConvolver()
    const tail = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const e = tail.getChannelData(ch)
      let soft = 0
      for (let i = 0; i < e.length; i++) {
        const k = i / e.length
        soft += (Math.random() * 2 - 1 - soft) * (0.55 - 0.45 * k)
        e[i] = soft * (1 - k) ** 3
      }
    }
    hall.buffer = tail
    this.echo = c.createGain()
    this.echo.gain.value = 0.5
    this.echo.connect(hall).connect(this.out)

    this.space = c.createBiquadFilter()
    this.space.type = 'lowpass'
    this.space.frequency.value = 18000
    this.space.connect(this.out)
    this.space.connect(this.echo)
    this.near = c.createGain()
    this.near.connect(this.out)
    const little = c.createGain()
    little.gain.value = 0.35
    this.near.connect(little).connect(this.echo)
    this.music = c.createGain()
    this.music.gain.value = 0
    this.duck = c.createGain()
    this.music.connect(this.duck)
    this.duck.connect(this.out)
    this.duck.connect(this.echo)
    this.grit = new Float32Array(1025)
    for (let i = 0; i < 1025; i++) this.grit[i] = Math.tanh((i / 512 - 1) * 4)

    // The engine: rushing gas and two low notes that beat against each other.
    this.engine = c.createGain()
    this.engine.gain.value = 0
    this.tone = c.createBiquadFilter()
    this.tone.type = 'lowpass'
    this.tone.frequency.value = 160
    const gas = c.createBufferSource()
    gas.buffer = this.noise
    gas.loop = true
    gas.connect(this.tone)
    gas.start()
    for (const f of [48, 48.7]) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'sawtooth'
      o.frequency.value = f
      g.gain.value = 0.28
      o.connect(g).connect(this.tone)
      o.start()
      this.hums.push(o)
    }
    this.tone.connect(this.engine).connect(this.out)
    this.bus = this.near
    this.ctx = c
  }

  private get now() { return this.clock ?? this.ctx!.currentTime }

  set muted(m: boolean) {
    this.isMuted = m
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : LOUD, this.now, 0.02)
  }
  set musical(on: boolean) { this.hasMusic = on }

  /** The music's key comes from the colour of the star. */
  tuneTo(hue: number) { this.key = KEYS[Math.round(hue * 100) % KEYS.length] }

  tick(s: Scene) {
    if (!this.ctx) return
    const t = this.now
    if (s.at === 'flight' && this.scene.at === 'menu') this.step = 0
    this.scene = s
    const flying = s.at === 'flight'
    this.engine.gain.setTargetAtTime(flying ? 0.24 + 0.1 * s.push : s.at === 'ending' ? 0.1 : 0, t, 0.15)
    this.tone.frequency.setTargetAtTime((s.inside ? 120 : 190) + s.progress * 110 + s.push * 170, t, 0.12)
    for (const [i, o] of this.hums.entries()) o.frequency.setTargetAtTime(48 + i * 0.7 + s.progress * 10 + s.push * 7, t, 0.15)
    this.space.frequency.setTargetAtTime(s.inside ? 6000 : 18000, t, 0.12)
    this.music.gain.setTargetAtTime(!this.hasMusic ? 0 : s.at === 'paused' ? MUSIC * 0.35 : MUSIC, t, 0.4)
    if (this.next < t) this.next = t + 0.05
    while (this.next < t + AHEAD_S) {
      if (this.hasMusic && !this.isMuted) this.bar(this.next)
      this.next += STEP_S * (s.at === 'menu' ? 1.5 : 1)
      this.step++
    }
  }

  /** One step of the music. It starts as a soft chord, and gains parts as the star comes near. */
  private bar(t: number) {
    const { at, progress, storm, danger } = this.scene
    const i = this.step % STEPS
    const chord = CHORDS[Math.floor(this.step / STEPS) % CHORDS.length]
    const flying = at === 'flight'
    if (i === 0) for (const [n, k] of chord.entries()) this.pad(t, this.key + 12 + k, STEPS * STEP_S * (at === 'menu' ? 1.5 : 1) + 0.9, n - 1)
    if (at === 'menu') {
      // A few far-off bells.
      if (i % 8 === 4 || i === 14 || i === 26) this.pluck(t, this.key + 36 + chord[(this.step * 5 + (i >> 2)) % 3], 0.075, 1.6, ((this.step * 7) % 11) / 5.5 - 1)
      return
    }
    if (!flying) return
    if (i % 4 === 0 || i % 16 === 14) this.bass(t, this.key + chord[0] + (i % 16 === 14 ? 12 : 0))
    const busy = storm ? 2 : progress > 0.55 ? 1 : 0
    if ((progress > 0.15 || storm) && (busy || i % 2 === 0)) {
      const up = [0, 1, 2, 1, 0, 2, 1, 2][i % 8]
      this.pluck(t, this.key + 24 + chord[up] + (i % 16 > 11 ? 12 : 0), i % 4 === 0 ? 0.075 : 0.045, 0.22, i % 2 ? 0.45 : -0.45)
    }
    if ((storm || progress > 0.4) && i % 8 === 0) this.kick(t)
    if (storm && i % 8 === 4) this.hiss(t, 1800, 0.14, 0.13)
    if ((storm || progress > 0.7) && i % 2 === 1) this.hiss(t, 7000, 0.035, 0.05)
    // A heartbeat when one more hit would end it.
    if (danger && (i % 16 === 0 || i % 16 === 3)) this.kick(t, 0.7)
  }

  private pad(t: number, note: number, long: number, side: number) {
    const c = this.ctx!, g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(320, t)
    f.frequency.linearRampToValueAtTime(900, t + long * 0.5)
    f.frequency.linearRampToValueAtTime(320, t + long)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.06, t + 1)
    g.gain.setValueAtTime(0.06, t + long - 1)
    g.gain.linearRampToValueAtTime(0, t + long)
    p.pan.value = side * 0.6
    for (const off of [-6, 6]) {
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = hz(note)
      o.detune.value = off
      o.connect(f)
      o.start(t)
      o.stop(t + long)
    }
    f.connect(g).connect(p).connect(this.music)
  }

  /** A struck glass note. */
  private pluck(t: number, note: number, gain: number, long: number, side: number, bus: AudioNode = this.music) {
    const c = this.ctx!, p = c.createStereoPanner()
    p.pan.value = clamp(side, -1, 1)
    p.connect(bus)
    for (const [k, loud] of [[1, 1], [2.01, 0.35], [3.98, 0.12]]) {
      const o = c.createOscillator(), g = c.createGain()
      o.frequency.value = hz(note) * k
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(gain * loud, t + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, t + long / Math.sqrt(k))
      o.connect(g).connect(p)
      o.start(t)
      o.stop(t + long)
    }
  }

  private bass(t: number, note: number) {
    const c = this.ctx!, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain()
    o.type = 'sawtooth'
    o.frequency.value = hz(note)
    f.type = 'lowpass'
    f.frequency.setValueAtTime(420, t)
    f.frequency.exponentialRampToValueAtTime(110, t + 0.3)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42)
    o.connect(f).connect(g).connect(this.music)
    o.start(t)
    o.stop(t + 0.44)
  }

  private kick(t: number, gain = 0.42) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain()
    o.frequency.setValueAtTime(130, t)
    o.frequency.exponentialRampToValueAtTime(42, t + 0.11)
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
    o.connect(g).connect(this.music)
    o.start(t)
    o.stop(t + 0.28)
  }

  private hiss(t: number, freq: number, gain: number, long: number) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise
    f.type = 'highpass'
    f.frequency.value = freq
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + long)
    s.connect(f).connect(g).connect(this.music)
    s.start(t, Math.random())
    s.stop(t + long)
  }

  /** Sends what follows to its place: outside the ship at `at`, or close by. */
  private place(at: V3 | null, f?: Flight): number {
    if (!at || !f) { this.bus = this.near; this.pan = 0; return 1 }
    this.bus = this.space
    this.pan = clamp((at.x - f.ship.x) / 13, -0.85, 0.85)
    return 1 / (1 + Math.max(0, at.z) / 150)
  }
  private outlet(g: GainNode) {
    const p = this.ctx!.createStereoPanner()
    p.pan.value = this.pan
    g.connect(p).connect(this.bus)
  }

  private beep(from: number, to: number, time: number, gain: number, type: OscillatorType = 'sine', delay = 0) {
    const c = this.ctx!, t = this.now + delay, o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + time)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + time)
    o.connect(g)
    this.outlet(g)
    o.start(t)
    o.stop(t + time + 0.02)
  }

  /** A burst of noise that sinks from `freq`. With `rise` it grows first, like something rushing past. */
  private boom(freq: number, time: number, gain: number, delay = 0, rise = 0.004) {
    const c = this.ctx!, t = this.now + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise
    s.loop = true
    f.type = 'lowpass'
    f.frequency.setValueAtTime(freq, t + rise)
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.1), t + rise + time)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + rise)
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + time)
    s.connect(f).connect(g)
    this.outlet(g)
    s.start(t, Math.random())
    s.stop(t + rise + time)
  }

  /** A sharp burst around one pitch, like stone splitting. */
  private crack(freq: number, time: number, gain: number, delay = 0) {
    const c = this.ctx!, t = this.now + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.setValueAtTime(freq * 1.5, t)
    f.frequency.exponentialRampToValueAtTime(freq * 0.6, t + time)
    f.Q.value = 0.9
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + time)
    s.connect(f).connect(g)
    this.outlet(g)
    s.start(t, Math.random())
    s.stop(t + time)
  }

  /** A heavy blow. Its grit adds higher notes, so small speakers that cannot play the bass still carry the weight. */
  private thump(from: number, to: number, time: number, gain: number) {
    const c = this.ctx!, t = this.now, o = c.createOscillator(), body = c.createGain(), w = c.createWaveShaper(), g = c.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + time * 0.6)
    body.gain.setValueAtTime(1, t)
    body.gain.exponentialRampToValueAtTime(0.05, t + time)
    w.curve = this.grit
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + time)
    o.connect(body).connect(w).connect(g)
    this.outlet(g)
    o.start(t)
    o.stop(t + time)
  }

  /** Pieces knocking together as they scatter, fewer and softer as they go. */
  private rubble(pieces: number, gain: number, after: number) {
    for (let i = 0; i < pieces; i++) {
      const late = i / pieces
      this.crack(500 + Math.random() * 1500, 0.04 + Math.random() * 0.05, gain * (1 - 0.7 * late), after + late * late * 0.6 + Math.random() * 0.05)
    }
  }

  private dip(time: number) {
    const t = this.now, g = this.duck.gain
    g.cancelScheduledValues(t)
    g.setTargetAtTime(0.35, t, 0.01)
    g.setTargetAtTime(1, t + 0.09, time / 3)
  }

  /** Notes above the key, one after another. */
  private tune(steps: number[], gap: number, gain = 0.16, long = 0.7) {
    steps.forEach((n, i) => this.pluck(this.now + i * gap, this.key + 24 + n, gain * 1.8, long, this.pan, this.bus))
  }

  pick() { if (this.ctx) { this.place(null); this.tune([12, 19], 0.05, 0.09, 0.4) } }
  /** The engines light, and the ship is gone. */
  launch() {
    if (!this.ctx) return
    this.place(null)
    this.boom(2600, 1.5, 0.5, 0, 0.35)
    this.beep(38, 120, 1.5, 0.35, 'sawtooth')
    this.beep(220, 1300, 1.1, 0.05, 'triangle')
  }

  play(c: Cue, f: Flight) {
    // Shots are silent: they never stop, so only hits make a sound.
    if (!this.ctx || c.type === 'shot') return
    const k = this.place(c.at, f)
    switch (c.type) {
      case 'chip':
        this.crack(2600, 0.05, 1.3 * k)
        this.thump(340, 110, 0.13, 0.55 * k)
        this.boom(1500, 0.14, 0.5 * k)
        this.rubble(2, 0.3 * k, 0.05)
        break
      case 'break': {
        const size = { large: 1, medium: 0.75, small: 0.5 }[c.size]
        this.dip(0.3 + 0.4 * size)
        // The shell splits, the weight lands, and the pieces fly apart.
        this.crack(1500 / size, 0.09, 1.7 * k)
        this.crack(700 / size, 0.16, 1.1 * k, 0.025)
        this.thump(300 / size, 62, 0.22 + 0.3 * size, (0.35 + 0.35 * size) * k)
        this.boom(1100 + 1400 * size, 0.35 + 0.75 * size, (0.4 + 0.4 * size) * k)
        this.rubble(Math.round(4 + 5 * size), 0.5 * k, 0.1)
        this.place(null)
        if (f.hits > 0) this.tune([SCALE[Math.min(SCALE.length - 1, f.hits - 1)] + 12], 0, 0.07, 0.5)
        break
      }
      case 'clang': for (const [n, g] of [[1180, 0.26], [1873, 0.17], [2951, 0.1]]) this.beep(n, n * 0.985, 0.5, g * k, 'sine'); break
      case 'saucer': for (let i = 0; i < 4; i++) this.beep(i % 2 ? 330 : 494, i % 2 ? 494 : 330, 0.22, 0.34, 'triangle', i * 0.2); break
      case 'saucerHit': this.beep(620, 280, 0.14, 0.4 * k, 'square'); this.boom(3000, 0.1, 0.5 * k); break
      case 'saucerDown': this.dip(0.6); this.crack(1900, 0.12, 1.4 * k); this.thump(280, 55, 0.45, 0.6 * k); this.boom(2200, 1.1, 0.8); this.beep(1100, 55, 0.9, 0.28, 'square'); this.place(null); this.tune([12, 15, 19, 24], 0.06, 0.1); break
      case 'bolt': this.beep(1100, 190, 0.28, 0.45 * k, 'sawtooth'); break
      default: this.place(null); this.aboard(c, f)
    }
  }

  /** What happens to the ship itself. */
  private aboard(c: Cue, f: Flight) {
    switch (c.type) {
      case 'hurt':
        this.dip(0.8)
        this.crack(900, 0.14, 1.8)
        this.thump(240, 48, 0.55, 1)
        this.boom(1500, 0.8, 0.9)
        this.beep(150, 32, 0.7, 0.6)
        for (let i = 0; i < 2; i++) this.beep(880, 870, 0.14, 0.1, 'square', 0.25 + i * 0.2)
        break
      case 'shieldHit': this.beep(1400, 180, 0.7, 0.3, 'triangle'); this.boom(5000, 0.4, 0.25); break
      case 'fuel': this.tune([12, 19, 24], 0.055, 0.12, 0.6); this.boom(900, 0.35, 0.16, 0, 0.12); break
      case 'lowFuel': this.tune([19, 15, 19, 15], 0.16, 0.2, 0.35); break
      case 'storm': this.boom(420, 3, 0.9, 0, 0.9); this.beep(62, 41, 2.6, 0.4, 'sawtooth'); break
      case 'lost':
        if (f.lostBy === 'fuel') this.beep(150, 24, 2.2, 0.35, 'sawtooth')
        else { this.boom(2600, 2.4, 1); this.beep(120, 24, 2, 0.8) }
        this.tune([12, 10, 7, 3, 0], 0.3, 0.12, 1.6)
        break
      case 'arrived': this.boom(1400, 2.6, 0.35, 0, 1.2); this.tune([0, 7, 12, 15, 19, 24], 0.14, 0.15, 2.2); break
      case 'nova': this.boom(6000, 1.8, 0.9, 0.12, 0.05); this.beep(60, 900, 0.16, 0.3); this.beep(900, 28, 1.5, 0.5, 'sine', 0.14); break
      case 'power': this.tune([12, 15, 19, 24, 27], 0.05, 0.12, 0.8); break
    }
  }
}
