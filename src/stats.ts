import type { Store } from './save'

/** Counts how the published game is played, with Google Analytics. It uses cookies, so nothing loads until the player allows it. */
const ID = 'G-CXJV9Q40D9'
const KEY = 'star-to-star.stats'

type Page = Window & { dataLayer?: unknown[] } & Record<string, unknown>

export class Stats {
  private loaded = false

  /** `offered` is false while developing and in the demo, so those are never counted. */
  constructor(private store: Store, readonly offered: boolean) {
    if (this.allowed) this.load()
  }

  private get answer() { try { return this.store.getItem(KEY) } catch { return 'no' } }
  get allowed() { return this.offered && this.answer === 'yes' }
  /** Whether the player has yet to be asked. */
  get asks() { return this.offered && this.answer === null }

  allow(yes: boolean) {
    try { this.store.setItem(KEY, yes ? 'yes' : 'no') } catch { return }
    const page = window as unknown as Page
    page[`ga-disable-${ID}`] = !yes
    if (yes) this.load()
    else for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0]
      if (!/^_ga(_|$)/.test(name)) continue
      const parts = location.hostname.split('.')
      for (let i = 0; i < parts.length; i++) document.cookie = `${name}=; path=/; max-age=0; domain=${parts.slice(i).join('.')}`
      document.cookie = `${name}=; path=/; max-age=0`
    }
  }

  count(event: string, details: Record<string, string | number | boolean> = {}) {
    if (this.allowed) this.send('event', event, details)
  }

  // Google's script only understands a list of arguments, not an array.
  private send(..._: unknown[]) {
    const page = window as unknown as Page
    ;(page.dataLayer ??= []).push(arguments)
  }

  private load() {
    if (this.loaded) return
    this.loaded = true
    this.send('js', new Date())
    this.send('config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false })
    const s = document.createElement('script')
    s.async = true
    s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`
    document.head.append(s)
  }
}
