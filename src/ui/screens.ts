import type { Flight } from '../game/flight'
import { HULL, LOW_FUEL } from '../game/flight'
import { home, trail, type Journey } from '../game/journey'
import { courseTo, type Route, type Star } from '../game/map'
import type { Graphics, Options } from '../save'
import { rides, type View } from '../game/ride'

const ROCKS: Record<Route, number> = { calm: 1, steady: 2, dense: 3 }
const ABOUT: Record<Route, string> = {
  calm: 'A quiet way, with room to breathe.',
  steady: 'A fair number of rocks, for more points.',
  dense: 'Rocks all the way, and the most points.',
}
const ROUTE = { calm: 'Calm route', steady: 'Steady route', dense: 'Dense route' }
export const VIEW_NAME: Record<View, string> = { cockpit: 'Cockpit', ride: 'Riding close', chase: 'From behind' }
const GRAPHICS_NAME: Record<Graphics, string> = { saver: 'Battery saver', balanced: 'Balanced', best: 'Best' }
const num = (n: number) => n.toLocaleString('en-US')
const css = (s: Star) => `hsl(${Math.round(s.hue * 360)} 90% 72%)`
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

export type Act = 'play' | 'new' | 'reallyNew' | 'title' | 'map' | 'launch' | 'pause' | 'resume' | 'quit' | 'retry' | 'shooting' | 'sound' | 'music' | 'view' | 'graphics' | 'steering' | 'stats' | 'allow' | 'refuse'

/** The text and buttons over the 3D view. Star names come from the game, so they are safe to insert. */
export class Screens {
  /** Whether to explain the controls for a finger rather than a mouse and keys. */
  touch = false

  constructor(private root: HTMLElement, private act: (a: Act) => void, private choose: (s: Star) => void, private stats: { offered: boolean; allowed: boolean; asks: boolean }) {
    root.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
      if (b) this.act(b.dataset.act as Act)
    })
  }

  private $(q: string) { return this.root.querySelector<HTMLElement>(q)! }

  /** One setting. Every value it can have takes up room, so changing it moves nothing. */
  private option(act: Act, label: string, values: string[], now: string) {
    return `<button data-act="${act}">${label}<b>${values.map(v => `<span${v === now ? ' class="on"' : ''}>${v}</span>`).join('')}</b></button>`
  }

  private options(o: Options, title = false) {
    const shoot = this.touch ? 'On touch' : 'Mouse or Space', onOff = ['On', 'Off']
    return `<div class="options">
      ${this.option('view', 'View', Object.values(VIEW_NAME), VIEW_NAME[o.view])}
      ${this.touch ? this.option('steering', 'Steering', ['Tilt', 'Drag'], o.steering === 'tilt' ? 'Tilt' : 'Drag') : ''}
      ${this.option('shooting', 'Shooting', ['Automatic', shoot], o.autoFire ? 'Automatic' : shoot)}
      ${this.option('graphics', 'Graphics', Object.values(GRAPHICS_NAME), GRAPHICS_NAME[o.graphics])}
      ${this.option('music', 'Music', onOff, o.music ? 'On' : 'Off')}
      ${this.option('sound', 'Sound', onOff, o.muted ? 'Off' : 'On')}
      ${title && this.stats.offered ? this.option('stats', 'Statistics', onOff, this.stats.allowed ? 'On' : 'Off') : ''}</div>`
  }

  /** Phones have their own fonts and text sizes. If the settings are too wide for the screen, they shrink to fit. */
  fitOptions() {
    const e = this.root.querySelector<HTMLElement>('.options')
    if (!e) return
    e.style.fontSize = ''
    const room = e.parentElement!.clientWidth - parseFloat(getComputedStyle(e.parentElement!).paddingLeft) * 2
    if (e.scrollWidth > room) e.style.fontSize = `${parseFloat(getComputedStyle(e).fontSize) * room / e.scrollWidth * 0.97}px`
  }

  /** Takes the question away. The picture stays where it is, so nothing jumps. */
  asked() { this.root.querySelector('.ask-stats')?.remove() }

  /** Shows changed settings in place, so the rest of the screen stays as it is. */
  refresh(o: Options) {
    const fresh = document.createElement('div')
    fresh.innerHTML = this.options(o, !!this.root.querySelector('[data-act=stats]'))
    fresh.querySelectorAll('button').forEach(b => { this.$(`.options [data-act="${b.dataset.act}"] b`).innerHTML = b.querySelector('b')!.innerHTML })
    const keys = this.root.querySelector('.keys')
    if (keys) keys.innerHTML = this.keys(o)
  }

  title(j: Journey, o: Options) {
    const reached = j.lanes.length - 1
    const h = home(j)
    // The name itself is part of the 3D scene, with the home star for its O.
    this.root.innerHTML = `<section class="title" style="--c:${css(h)}"><h1>Asteroids</h1>
      ${this.stats.asks ? `<div class="ask-stats" role="region" aria-label="Statistics"><p>Can we count how you play? It uses cookies. <a href="https://github.com/karthikeyan-amk/asteroids#statistics" target="_blank" rel="noopener">Learn more</a></p>
        <button data-act="allow">Allow</button><button data-act="refuse">No thanks</button></div>` : ''}
      <div class="start"><p class="lead">${reached
        ? `You're at ${h.name}, ${num(reached)} ${reached === 1 ? 'star' : 'stars'} from where you began, with ${num(j.score)} points.`
        : 'Fly from star to star. Break asteroids for the fuel inside, and get home by escape pod if you don’t make it.'}</p>
        <div class="actions"><button class="main" data-act="play">${reached ? 'Continue your journey' : 'Start flying'}</button>
        ${reached ? '<button class="plain" data-act="new">New journey</button>' : ''}</div></div>
      ${this.options(o, true)}</section>`
  }

  confirmNew(j: Journey) {
    this.root.innerHTML = `<section class="title" style="--c:${css(home(j))}"><div class="start"><h2 class="ask">Start a new journey?</h2>
      <p class="lead">You'll lose your place at ${home(j).name} and your ${num(j.score)} points. This can't be undone.</p>
      <div class="actions"><button class="main" data-act="title">Keep my journey</button><button class="plain" data-act="reallyNew">Start again</button></div></div></section>`
  }

  map(j: Journey, open: Star[], chosen: number) {
    const h = home(j)
    const reached = j.lanes.length - 1
    this.root.innerHTML = `<section class="title map"><header class="map-top"><div><h2>Where to next?</h2>
          <p>You're at ${h.name}${reached ? `, ${num(reached)} ${reached === 1 ? 'star' : 'stars'} into your journey` : ', where your journey begins'}.</p>${this.trail(j)}</div>
        <div class="right"><div class="num">${num(j.score)} points</div><button class="plain" data-act="title">Main menu</button></div></header>
      ${open.map((s, i) => `<div class="tag" data-tag="${i}" style="color:${css(s)}">${s.name}</div>`).join('')}
      <div class="start"><div class="about num"></div><div class="actions"><button class="main" data-act="launch"></button></div></div>
      <nav class="routes" aria-label="Stars you can reach">${open.map((s, i) => `<button class="route" data-i="${i}" style="--c:${css(s)}"><b>${s.name}</b><span>${ROUTE[s.route]}</span>${this.rocks(s)}</button>`).join('')}</nav></section>`
    this.root.querySelectorAll<HTMLElement>('.route').forEach((b, i) => { b.onclick = b.onmouseenter = b.onfocus = () => this.choose(open[i]) })
    this.pickRoute(open, chosen)
  }

  private rocks(s: Star) {
    return `<i class="rocks" aria-hidden="true">${[1, 2, 3].map(n => `<i class="${n <= ROCKS[s.route] ? 'on' : ''}"></i>`).join('')}</i>`
  }

  private trail(j: Journey) {
    return `<div class="trail" role="img" aria-label="${num(j.lanes.length - 1)} stars reached">${trail(j, 9).map(s => `<i style="--c:${css(s)}"></i>`).join('')}</div>`
  }

  /** Shows what the way to the chosen star is like. */
  pickRoute(open: Star[], chosen: number) {
    const s = open[chosen], c = courseTo(s)
    this.$('.map').style.setProperty('--c', css(s))
    this.$('.about').innerHTML = `<p class="lead">${ABOUT[s.route]}${c.saucers ? ' Saucers patrol this way.' : ''}</p>
      <p class="facts"><b>${clock(c.duration)}</b> flight <b>${c.bonus > 1 ? `×${c.bonus}` : '×1'}</b> points</p>`
    this.$('.main').textContent = `Fly to ${s.name}`
    this.root.querySelectorAll('.route').forEach((b, i) => { b.classList.toggle('on', i === chosen); b.setAttribute('aria-pressed', String(i === chosen)) })
    // The chosen star's name is already across the sky.
    this.root.querySelectorAll('.tag').forEach((e, i) => e.classList.toggle('off', i === chosen))
  }

  mapTick(spots: { x: number; y: number }[]) {
    spots.forEach((p, i) => { const e = this.$(`[data-tag="${i}"]`); e.style.left = `${p.x * 100}%`; e.style.top = `${p.y * 100}%` })
  }

  hud(from: Star, to: Star, view: View) {
    this.root.innerHTML = `<div class="hud"><div class="edge"></div><div class="top">
        <div><div class="score num"></div><div class="combo"></div></div>
        <div class="way"><div class="names"><span>${from.name}</span><b>${to.name}</b></div><div class="line"><i></i><s></s></div></div>
        <div class="gauges"><div class="hull"><span>Hull</span>${'<i></i>'.repeat(HULL)}</div>
        <div class="fuel"><span>Fuel</span><u><i></i></u></div></div></div>
      <div class="yoke"></div><div class="say" role="status"></div><div class="powers"></div>
      <button class="look" data-act="view"><kbd>V</kbd><span></span></button>
      <button class="halt" data-act="pause" aria-label="Pause"><i></i><i></i></button></div>`
    this.viewName(view)
  }
  viewName(v: View) { this.root.querySelector('.look span')?.replaceChildren(VIEW_NAME[v]) }

  /** Shows a short message during a flight. */
  say(text: string, seconds = 2.6) {
    const e = this.root.querySelector<HTMLElement>('.say')
    if (!e) return
    e.textContent = text
    e.getAnimations().forEach(a => a.cancel())
    e.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: seconds * 1000, fill: 'forwards' })
  }

  /** The crosshair, as fractions from the top left. It closes on what the next shot would go for. */
  yoke(at: { x: number; y: number } | null, on: 'nothing' | 'target' | 'iron' = 'nothing') {
    const e = this.root.querySelector<HTMLElement>('.yoke')
    if (!e) return
    e.style.opacity = at ? '1' : '0'
    e.dataset.on = on
    if (at) { e.style.left = `${at.x * 100}%`; e.style.top = `${at.y * 100}%` }
  }

  /** What to know, during the first flight. */
  tips(o: Options) {
    const hud = this.root.querySelector('.hud')
    const list = this.touch
      ? [o.steering === 'tilt' ? `Tilt the phone to fly${o.autoFire ? '' : ', and hold a finger down to shoot'}` : o.autoFire ? 'Drag a finger anywhere to fly' : 'Drag a finger anywhere to fly and shoot', 'Put the crosshair on rocks to break them', 'Broken rocks leave green crystals. Fly through them for fuel', 'Shots bounce off iron rocks. Dodge those', 'Tap the view name to change the view']
      : [...(rides(o.view) ? ['Point where you want to fly'] : []), o.autoFire ? 'Point at rocks to shoot them' : 'Point at a rock, and hold the mouse button or Space to shoot', 'Broken rocks leave green crystals. Fly through them for fuel', 'Shots bounce off iron rocks. Dodge those', 'Press V to change the view']
    // Stops by itself when this flight's display is gone.
    list.forEach((t, i) => setTimeout(() => { if (hud?.isConnected) this.say(t, 4.4) }, 700 + i * 4800))
  }

  hudTick(f: Flight, inside: boolean) {
    this.$('.hud').classList.toggle('inside', inside)
    const set = (q: string, text: string) => { const e = this.$(q); if (e.textContent !== text) e.textContent = text }
    set('.score', num(f.score))
    set('.combo', f.combo > 1 ? `Combo ×${f.combo}` : '')
    this.$('.line i').style.transform = `scaleX(${f.progress})`
    this.$('.line s').style.left = `${f.progress * 100}%`
    this.$('.fuel i').style.transform = `scaleX(${f.fuel})`
    this.$('.fuel').classList.toggle('low', f.fuel < LOW_FUEL)
    this.$('.hull').classList.toggle('low', f.hull === 1)
    this.root.querySelectorAll('.hull i').forEach((e, i) => e.classList.toggle('gone', i >= f.hull))
    const on = [f.shield && ['Shield', 'var(--teal)'], f.triple > 0 && [`Triple shot ${Math.ceil(f.triple)}`, '#ffe08a'], f.rapid > 0 && [`Rapid fire ${Math.ceil(f.rapid)}`, '#ff9a5a']].filter(Boolean) as string[][]
    const html = on.map(([t, c]) => `<span class="num" style="color:${c}">${t}</span>`).join('')
    const p = this.$('.powers')
    if (p.dataset.now !== html) { p.dataset.now = html; p.innerHTML = html }
    this.$('.edge').style.opacity = f.hull < HULL && f.phase === 'flying' ? String(Math.max(0, f.safe - 1) + (f.hull === 1 ? 0.16 : 0)) : '0'
  }

  private keys(o: Options) {
    return this.touch && o.steering === 'tilt' ? `<b>Tilt the phone</b> to steer${o.autoFire ? '' : ', and <b>hold a finger down</b> to shoot'}. Hold it any way you like.` : this.touch ? `<b>Drag a finger</b> anywhere to steer${o.autoFire ? '' : ' and shoot'}. <b>Lift it</b> to steady the ship.` : `<b>Mouse, arrows or WASD</b> to steer, ${o.autoFire ? '' : '<b>mouse button or Space</b> to shoot, '}<b>V</b> to change view, <b>P</b> to pause, <b>M</b> for sound`
  }

  pause(o: Options, from: Star, to: Star, progress: number) {
    this.root.innerHTML = `<section class="title paused" style="--c:${css(to)}"><h2 class="big">Paused</h2>
      <div class="start"><p class="keys">${this.keys(o)}</p>
        ${this.way(from, to, progress)}
        <div class="actions"><button class="main" data-act="resume">Keep flying</button><button class="plain" data-act="quit">Give up this flight</button></div></div>
      ${this.options(o)}</section>`
  }

  /** The way between two stars, and how far the ship got. */
  private way(from: Star, to: Star, k: number, broke = false) {
    return `<div class="trip${broke ? ' broke' : ''}" style="--from:${css(from)};--to:${css(to)};--k:${(k * 100).toFixed(1)}%">
      <span>${from.name}</span><div class="path"><i></i><s></s></div><span>${to.name}</span></div>`
  }

  arrived(to: Star, f: Flight, j: Journey) {
    this.root.innerHTML = `<section class="title place" style="--c:${css(to)}"><h1>You reached ${to.name}</h1>
      <div class="start"><p class="lead">You made it. ${to.name} is your home star now, and your ship is as good as new.</p>
        ${this.trail(j)}
        <div class="actions"><button class="main" data-act="map">Choose the next star</button></div></div>
      <dl class="tally num"><dt>This flight</dt><dd>${num(f.score)}</dd><dt>Whole journey</dt><dd>${num(j.score)}</dd><dt>Stars reached</dt><dd>${num(j.lanes.length - 1)}</dd></dl></section>`
  }

  lost(from: Star, to: Star, f: Flight) {
    const dry = f.lostBy === 'fuel'
    this.root.innerHTML = `<section class="title place" style="--c:${css(from)}"><h1>Safely back at ${from.name}</h1>
      <div class="start"><p class="lead">Your ship ${dry ? 'ran out of fuel' : 'broke up'} on the way to ${to.name}, but the escape pod brought you home. Your stars and saved points are safe.</p>
        ${this.way(from, to, f.progress, true)}
        <div class="actions"><button class="main" data-act="retry">Try again</button><button class="plain" data-act="map">Pick another star</button></div></div>
      <p class="hint">${dry ? 'Small rocks leave the most green crystals. Each one fills a fifth of your tank.' : 'Shots bounce off dark iron rocks, so steer around them. The radar shows what will hit you in red.'}</p></section>`
  }

  none() { this.root.innerHTML = '' }
  message(title: string, text: string) { this.root.innerHTML = `<section class="sheet"><h2>${title}</h2><p>${text}</p></section>` }
}
