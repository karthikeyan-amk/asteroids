import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Flight, REACH_X, REACH_Y, SHIP_SPEED } from './game/flight'
import { arrive, choices, home, newJourney, type Journey } from './game/journey'
import { courseTo, type Star } from './game/map'
import { nextView, rides } from './game/ride'
import { autopilot } from './game/pilot'
import { GRAPHICS, loadJourney, loadOptions, saveJourney, saveOptions, type Store } from './save'
import { Sound } from './sound'
import { Screens, type Act } from './ui/screens'
import { ENDING_S, FlightView } from './view/flight-view'
import { MapView } from './view/map-view'
import { loadModels } from './view/models'
import { PlaceView } from './view/place-view'
import { TitleView } from './view/title-view'

/** `ratio` is the most pixels drawn for each one of the window's, and `fps` the most frames a second. */
const QUALITY = {
  saver: { ratio: 1, fps: 30, rich: false },
  balanced: { ratio: 1.5, fps: 60, rich: true },
  best: { ratio: 2, fps: Infinity, rich: true },
}
const PAUSED_FPS = 10

type Mode = 'title' | 'confirm' | 'leaving' | 'map' | 'flight' | 'paused' | 'result'

/** `?demo` plays by itself and never saves. */
const demo = new URLSearchParams(location.search).has('demo')
const nowhere: Store = { getItem: () => null, setItem: () => {} }
const store: Store = demo ? nowhere : { getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) }
const freshSeed = () => Math.floor(Math.random() * 2 ** 32)

const options = loadOptions(store)
let journey: Journey = loadJourney(store) ?? newJourney(freshSeed())
let mode: Mode = 'title'
let open: Star[] = []
let chosen = 0
let flight: Flight | null = null
let to: Star | null = null
let from: Star | null = null
let pointerSteers = false
const pointer = new THREE.Vector2()

const QUIET = { at: 'menu', progress: 0, push: 0, inside: false, storm: false, danger: false } as const
const sound = new Sound()
sound.muted = options.muted
sound.musical = options.music
const white = document.getElementById('white')!
const screens = new Screens(document.getElementById('ui')!, act, s => choose(open.indexOf(s)))

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const EXPOSURE = 1.1
  renderer.toneMappingExposure = EXPOSURE
  renderer.shadowMap.enabled = true
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  const models = await loadModels()
  const view = new FlightView(models, env, renderer)
  camera = view.camera
  const title = new TitleView(models, env, renderer)
  const place = new PlaceView(models, env, renderer)
  const map = new MapView(models, env, renderer)

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  const pass = new RenderPass(map.scene, map.camera)
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.6, 1)
  composer.addPass(pass)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  const resize = () => {
    const w = innerWidth, h = innerHeight
    const q = QUALITY[options.graphics]
    const ratio = Math.min(devicePixelRatio, q.ratio)
    bloom.enabled = view.shadows = title.shadows = q.rich
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    composer.setPixelRatio(ratio)
    composer.setSize(w, h)
    view.resize(w, h, ratio)
    map.resize(w, h, ratio)
    title.resize(w, h, ratio)
    place.resize(w, h, ratio)
  }
  setGraphics = resize
  addEventListener('resize', resize)
  resize()

  showMap = () => { map.show(journey); open = choices(journey); chosen = Math.min(chosen, open.length - 1) }
  beginFlight = () => view.begin(from!, to!)
  setView = () => view.watch(options.view)
  setView()
  // The map has its own copies of the stars.
  pickStar = () => { const s = map.pick(pointer); return open.find(o => o.lane === s?.lane) ?? null }
  showTitle = () => { showMap(); title.show(home(journey), map.scene.background) }
  showPlace = (s, safe) => place.show(s, safe)
  flyIn = () => title.leave()
  showTitle()
  // Prepare everything a flight draws now, so the first one starts smoothly.
  view.begin(home(journey), open[0])
  pass.scene = view.scene
  pass.camera = view.camera
  view.warm(() => composer.render(0))
  screens.title(journey, options)

  let last = performance.now()
  let demoWait = 0
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    // Drawing no more often than needed keeps the computer cool.
    if (now - last < 1000 / (mode === 'paused' ? PAUSED_FPS : QUALITY[options.graphics].fps) - 3) return
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    if (mode === 'flight') demoWait = 0
    if (demo && (demoWait += dt) > (mode === 'result' ? 5 : 1.5) && mode !== 'flight') {
      demoWait = 0
      if (mode === 'title') act('play')
      else if (mode === 'map') { chosen = Math.floor(Math.random() * open.length); launch(open[chosen]) }
      else if (mode === 'result') act('map')
    }
    const inFlight = flight !== null && mode !== 'map' && mode !== 'title' && mode !== 'confirm' && mode !== 'leaving' && mode !== 'result'
    if (inFlight && flight) {
      const f = flight
      const run = mode === 'paused' ? 0 : dt
      if (f.phase === 'flying' && mode === 'flight') {
        if (demo) autopilot(f)
        else {
          if (pointerSteers) f.controls.aim = view.aim(pointer, f, REACH_X, REACH_Y)
          f.controls.sight = pointerSteers ? view.sight(pointer) : null
        }
        f.advance(run)
      }
      for (const c of f.cues.splice(0)) { view.cue(c, f); sound.play(c, f); if (c.type === 'storm') screens.say('Asteroid storm'); if (c.type === 'lowFuel') screens.say('Low fuel: collect green crystals') }
      view.update(f, run)
      sound.tick({
        at: mode === 'paused' ? 'paused' : f.phase === 'flying' ? 'flight' : 'ending', progress: f.progress,
        push: Math.min(1, Math.hypot(f.ship.vx, f.ship.vy) / SHIP_SPEED), inside: view.inside, storm: f.storm, danger: f.hull === 1,
      })
      if (mode === 'flight') {
        screens.hudTick(f, view.inside)
        const on = !f.locked ? 'nothing' : 'iron' in f.locked && f.locked.iron ? 'iron' : 'target'
        screens.yoke(pointerSteers && f.phase === 'flying' ? { x: (pointer.x + 1) / 2, y: (1 - pointer.y) / 2 } : null, on)
      }
      white.style.opacity = f.phase === 'arrived' && mode === 'flight' ? String(Math.max(0, Math.min(1, (view.ending - ENDING_S.arrived + 1.1) / 1.1))) : fade()
      if (mode === 'flight' && f.phase !== 'flying' && view.ending > ENDING_S[f.phase]) finish(f)
      pass.scene = view.scene
      pass.camera = view.camera
    } else if (mode === 'result') {
      sound.tick(QUIET)
      white.style.opacity = fade()
      dark = Math.max(0, dark - dt * 1.4)
      place.update(dt, pointer)
      pass.scene = place.scene
      pass.camera = place.camera
    } else if (mode !== 'map') {
      sound.tick(QUIET)
      title.update(dt, pointer)
      // The star's light fills the screen, and clears to show the map.
      white.style.opacity = mode === 'leaving' ? String(Math.max(0, (title.gone - 0.8) / 0.2)) : fade()
      pass.scene = title.scene
      pass.camera = title.camera
      if (title.gone >= 1 && mode === 'leaving') goMap()
    } else {
      sound.tick(QUIET)
      white.style.opacity = fade()
      map.update(dt, open[chosen], pointer)
      screens.mapTick(open.map(s => map.under(s)))
      pass.scene = map.scene
      pass.camera = map.camera
    }
    document.body.classList.toggle('flying', mode === 'flight')
    // After a crash the picture goes dark, and comes back at the star.
    const leaving = inFlight && flight?.phase === 'lost' ? Math.max(0, view.ending - ENDING_S.lost + 0.6) / 0.6 : 0
    renderer.toneMappingExposure = EXPOSURE * (1 - (inFlight ? Math.min(1, Math.max(view.shade, leaving)) : mode === 'result' ? Math.min(1, dark) : 0))
    composer.render(dt)
  }
  requestAnimationFrame(frame)
}

/** How dark the picture is as the escape pod arrives. */
let dark = 0
const fade = () => String(Math.max(0, Number(white.style.opacity) - 0.03))
let camera: THREE.PerspectiveCamera | null = null
let showMap = () => {}
let showTitle = () => {}
let flyIn = () => {}
let showPlace: (s: Star, safe: boolean) => void = () => {}
let beginFlight = () => {}
let setView = () => {}
let setGraphics = () => {}
let pickStar: () => Star | null = () => null

function choose(i: number) {
  if (i < 0 || i === chosen) return
  chosen = i
  screens.pickRoute(open, chosen)
  sound.pick()
}

function launch(s: Star) {
  if (mode !== 'map' && mode !== 'result') return
  sound.wake()
  from = home(journey)
  to = s
  flight = new Flight(courseTo(s), freshSeed(), options.autoFire)
  pointerSteers = false
  mode = 'flight'
  sound.tuneTo(to.hue)
  beginFlight()
  screens.hud(from, to, options.view)
  if (journey.lanes.length === 1) screens.tips(options)
  sound.launch()
}

/** Progress is saved the moment the star is reached, before anything is shown. */
function finish(f: Flight) {
  mode = 'result'
  if (f.phase === 'arrived') {
    journey = arrive(journey, to!, f.score)
    saveJourney(store, journey)
    chosen = 0
    dark = 0
    showPlace(to!, true)
    screens.arrived(to!, f, journey)
  } else {
    dark = 1
    showPlace(from!, false)
    screens.lost(from!, to!, f)
  }
  document.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true })
}

/** Flies into the star, then opens the map. */
function play() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { goMap(); return }
  mode = 'leaving'
  screens.none()
  sound.launch()
  flyIn()
}

function goMap() {
  mode = 'map'
  flight = null
  showMap()
  screens.map(journey, open, chosen)
}

function pause() {
  if (mode !== 'flight' || flight?.phase !== 'flying' || demo) return
  flight.release()
  mode = 'paused'
  screens.pause(options, from!, to!, flight!.progress)
}

function resume() {
  if (mode !== 'paused') return
  mode = 'flight'
  screens.hud(from!, to!, options.view)
}

function act(a: Act) {
  sound.wake()
  switch (a) {
    case 'play': play(); break
    case 'new': mode = 'confirm'; screens.confirmNew(journey); break
    case 'reallyNew': journey = newJourney(freshSeed()); chosen = 0; saveJourney(store, journey); goMap(); break
    case 'title': mode = 'title'; flight = null; showTitle(); screens.title(journey, options); break
    case 'launch': launch(open[chosen]); break
    case 'map': case 'quit': goMap(); break
    case 'resume': resume(); break
    case 'retry': launch(to!); break
    case 'shooting': options.autoFire = !options.autoFire; if (flight) flight.autoFire = options.autoFire; optionsChanged(); break
    case 'view':
      options.view = nextView(options.view)
      setView()
      optionsChanged()
      screens.viewName(options.view)
      // Otherwise Space would press the button again instead of shooting.
      ;(document.activeElement as HTMLElement | null)?.blur()
      break
    case 'graphics':
      options.graphics = GRAPHICS[(GRAPHICS.indexOf(options.graphics) + 1) % GRAPHICS.length]
      setGraphics()
      optionsChanged()
      break
    case 'music': options.music = !options.music; optionsChanged(); break
    case 'sound': options.muted = !options.muted; optionsChanged(); break
  }
}

function optionsChanged() {
  sound.muted = options.muted
  sound.musical = options.music
  saveOptions(store, options)
  if (mode === 'title') screens.title(journey, options)
  if (mode === 'paused') screens.pause(options, from!, to!, flight!.progress)
}

const STEER: Record<string, 'left' | 'right' | 'up' | 'down'> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
}

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.code === 'KeyM' && !e.repeat) { act('sound'); return }
  if (e.code === 'KeyV' && !e.repeat) { act('view'); return }
  const way = STEER[e.code]
  if (mode === 'flight' && flight) {
    if (way) { flight.controls[way] = true; pointerSteers = false }
    if (e.code === 'Space') flight.pressFire(true)
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) pause()
    if (way || e.code === 'Space') e.preventDefault()
    return
  }
  if (e.repeat) return
  if (mode === 'leaving') { goMap(); return }
  if (mode === 'paused' && (e.code === 'KeyP' || e.code === 'Escape')) resume()
  else if (mode === 'confirm' && e.code === 'Escape') act('title')
  else if (mode === 'map') {
    if (way) { choose((chosen + (way === 'right' || way === 'down' ? 1 : open.length - 1)) % open.length); (document.activeElement as HTMLElement | null)?.blur(); e.preventDefault() }
    // A focused button handles Enter and Space itself.
    else if ((e.code === 'Enter' || e.code === 'Space') && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); launch(open[chosen]) }
    else if (e.code === 'Escape') act('title')
  } else if (e.code === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) document.querySelector<HTMLElement>('.main')?.click()
})
addEventListener('keyup', e => {
  if (!flight) return
  const way = STEER[e.code]
  if (way) flight.controls[way] = false
  if (e.code === 'Space') flight.pressFire(false)
})
const point = (e: MouseEvent) => { pointer.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2) }
addEventListener('pointermove', e => {
  point(e)
  if (mode === 'flight') pointerSteers = true
  if (mode === 'map' && e.target instanceof HTMLElement && !e.target.closest('button')) {
    const s = pickStar()
    document.body.style.cursor = s ? 'pointer' : ''
  } else document.body.style.cursor = ''
})
addEventListener('click', e => {
  // The click that started it arrives here too, so only a later one skips.
  if (mode === 'leaving' && !(e.target as HTMLElement).closest('[data-act]') && document.contains(e.target as Node)) { goMap(); return }
  if (mode !== 'map' || (e.target as HTMLElement).closest('button')) return
  point(e)
  const s = pickStar()
  if (!s) return
  // The first click chooses a star, and the next one flies there.
  if (s === open[chosen]) launch(s)
  else choose(open.indexOf(s))
})
addEventListener('pointerdown', e => { if (mode === 'flight' && flight && e.button === 0 && !(e.target as HTMLElement).closest('button')) { point(e); pointerSteers = true; flight.pressFire(true) } })
addEventListener('pointerup', () => flight?.pressFire(false))
// The ship must not keep turning when the pointer has left the window.
document.documentElement.addEventListener('pointerleave', () => { if (mode === 'flight' && rides(options.view)) pointer.set(0, 0) })
addEventListener('blur', pause)
document.addEventListener('visibilitychange', () => { sound.hidden(document.hidden); if (document.hidden) pause() })

if (import.meta.env.DEV) Object.assign(window, { game: { get mode() { return mode }, get flight() { return flight }, get journey() { return journey }, get camera() { return camera } } })

start().catch(e => {
  console.error(e)
  screens.message('The game could not start', 'Your browser may not support 3D graphics, or a model file is missing or damaged. Reload the page to try again.')
})
