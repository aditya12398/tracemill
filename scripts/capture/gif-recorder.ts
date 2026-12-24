import type { CdpClient } from './cdp-client'
import { pathToFileURL } from 'node:url'
import type { ThemeName } from './capture-page'

export interface Clip { x: number; y: number; width: number; height: number }
export interface Shot { file: string; theme: ThemeName; route: string; clip: Clip; /** pixels in the picture for each pixel of the page */ scale: number; /** how wide the window is, 1440 when left out */ window?: number }

/** the page's own clock, moved by hand: timers, frames, CSS and SVG motion all follow it, so every recording is the same */
const CLOCK = `(() => {
  let now = 0, id = 1
  const base = Date.now()
  const frames = new Map(), timers = new Map(), seen = new WeakMap()
  performance.now = () => now
  Date.now = () => base + now
  window.requestAnimationFrame = (f) => { frames.set(id, f); return id++ }
  window.cancelAnimationFrame = (n) => { frames.delete(n) }
  window.setTimeout = (f, ms = 0, ...a) => { timers.set(id, { at: now + ms, run: () => f(...a) }); return id++ }
  window.clearTimeout = (n) => { timers.delete(n) }
  window.__tick = (ms) => {
    now += ms
    for (const [n, t] of [...timers]) if (t.at <= now) { timers.delete(n); t.run() }
    const due = [...frames.values()]
    frames.clear()
    for (const f of due) f(now)
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) { seen.set(a, now); a.pause() }
      a.currentTime = now - seen.get(a)
      const end = a.effect && a.effect.getComputedTiming().endTime
      if (Number.isFinite(end) && a.currentTime >= end) a.finish()
    }
    for (const s of document.querySelectorAll('svg')) { s.pauseAnimations(); s.setCurrentTime(now / 1000) }
  }
})()`

/** Takes pictures of a report page, one at a time or as evenly spaced frames of its real motion. */
export class GifRecorder {
  private constructor(private readonly cdp: CdpClient, private readonly target: string, private readonly sid: string, private readonly shot: Shot) {}

  static async open(cdp: CdpClient, shot: Shot): Promise<GifRecorder> {
    const { targetId } = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
    const r = new GifRecorder(cdp, targetId, sessionId, shot)
    await cdp.send('Page.enable', {}, sessionId)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: shot.window ?? 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId)
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: shot.theme }, { name: 'prefers-reduced-motion', value: 'no-preference' }] }, sessionId)
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK }, sessionId)
    await cdp.send('Page.navigate', { url: pathToFileURL(shot.file).href + shot.route }, sessionId)
    await r.until('document.querySelector(".tm-content, .tm-stage") !== null')
    await r.run('document.fonts.ready.then(() => 1)')
    // what starts when it comes into view is told so by the browser, on the browser's own time
    await Bun.sleep(300)
    return r
  }

  async tick(ms: number): Promise<void> { await this.run(`window.__tick(${ms})`) }

  /** lets every motion on the page come to its end */
  async finish(): Promise<void> { for (let i = 0; i < 80; i++) await this.tick(100) }

  async hover(selector: string): Promise<void> {
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...await this.middle(selector) }, this.sid)
  }

  async click(selector: string): Promise<void> {
    const at = { ...await this.middle(selector), button: 'left', clickCount: 1 }
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }, this.sid)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }, this.sid)
    // the page draws itself again on the browser's own time
    await Bun.sleep(150)
  }

  private async middle(selector: string): Promise<{ x: number; y: number }> {
    const at = await this.run<{ x: number; y: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } })()`)
    if (at === null) throw new Error(`nothing on the page fits ${selector}`)
    return at
  }

  async picture(): Promise<Uint8Array> {
    const { data } = await this.cdp.send<{ data: string }>('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...this.shot.clip, scale: this.shot.scale } }, this.sid)
    return new Uint8Array(Buffer.from(data, 'base64'))
  }

  async close(): Promise<void> { await this.cdp.send('Target.closeTarget', { targetId: this.target }) }

  private async until(what: string): Promise<void> {
    for (let i = 0; i < 100; i++) {
      if (await this.run<boolean>(what).catch(() => false)) return
      await Bun.sleep(50)
    }
    throw new Error(`the page never came to: ${what}`)
  }

  private async run<T>(expression: string): Promise<T> {
    const r = await this.cdp.send<{ result?: { value?: T }; exceptionDetails?: { exception?: { description?: string }; text?: string } }>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, this.sid)
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result?.value as T
  }
}
