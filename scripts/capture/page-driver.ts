import { pathToFileURL } from 'node:url'

import type { Step, ThemeName } from './capture-page'
import type { CdpClient } from './cdp-client'

export interface ConsoleEntry {
  type: string
  text: string
}

export interface NetworkEntry {
  url: string
  method: string
  type: string
}

export interface PageTiming {
  loadMs: number
  firstDrawMs: number
}

export interface PageLogs {
  console: ConsoleEntry[]
  errors: string[]
  network: NetworkEntry[]
  dialogs: string[]
  timing: PageTiming
  settled: boolean
}

const KEY_CODES: Record<string, { code: string; keyCode: number }> = {
  Escape: { code: 'Escape', keyCode: 27 },
  Tab: { code: 'Tab', keyCode: 9 },
  Enter: { code: 'Enter', keyCode: 13 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Space: { code: 'Space', keyCode: 32 },
  ' ': { code: 'Space', keyCode: 32 },
}

const DISABLE_ANIMATIONS_SCRIPT = `
(() => {
  const injectStyle = () => {
    if (document.getElementById('__tm_capture_style')) return;
    const style = document.createElement('style');
    style.id = '__tm_capture_style';
    style.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }';
    (document.head || document.documentElement).appendChild(style);
  };
  if (document.documentElement) injectStyle();
  else document.addEventListener('DOMContentLoaded', injectStyle, { once: true });

  window.__firstDraw = 0;
  const checkDraw = () => {
    const app = document.getElementById('app');
    if (app && (app.querySelector('.tm-content') || app.querySelector('.content'))) {
      window.__firstDraw = performance.now();
      return true;
    }
    return false;
  };
  const mo = new MutationObserver(() => {
    if (checkDraw()) mo.disconnect();
  });
  const startObserve = () => {
    if (!checkDraw()) mo.observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.documentElement) startObserve();
  else document.addEventListener('DOMContentLoaded', startObserve, { once: true });
})();
`

const CLEAR_SAVED_THEME_SCRIPT = `try { localStorage.removeItem('process-theme'); } catch (e) {}`

const STORAGE_BLOCK_SCRIPT = `
(() => {
  const throwBlocked = () => { throw new DOMException('storage blocked', 'SecurityError'); };
  Storage.prototype.setItem = throwBlocked;
  Storage.prototype.getItem = throwBlocked;
})();
`

export class PageDriver {
  private targetId: string | null = null
  private sessionId: string | null = null
  private readonly consoleEntries: ConsoleEntry[] = []
  private readonly errors: string[] = []
  private readonly networkEntries: NetworkEntry[] = []
  private readonly dialogs: string[] = []
  private timing: PageTiming = { loadMs: 0, firstDrawMs: 0 }
  private settled = true
  private loadResolvers: Array<() => void> = []
  private readonly boundHandlers: Array<{ event: string; fn: (params: unknown, sid?: string) => void }> = []

  constructor(private readonly cdp: CdpClient) {}

  async open(
    filePath: string,
    theme: ThemeName,
    options: { storageBlocked?: boolean; route?: string } = {},
  ): Promise<void> {
    const created = await this.cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
    this.targetId = created.targetId
    const attached = await this.cdp.send<{ sessionId: string }>('Target.attachToTarget', {
      targetId: this.targetId,
      flatten: true,
    })
    this.sessionId = attached.sessionId

    this.listen('Runtime.consoleAPICalled', (raw) => {
      const p = raw as { type?: string; args?: Array<{ value?: unknown; description?: string }> }
      const text = (p.args ?? []).map((a) => (a.value !== undefined ? String(a.value) : a.description ?? '')).join(' ')
      this.consoleEntries.push({ type: p.type ?? 'log', text })
      if (p.type === 'error') this.errors.push(`console.error: ${text}`)
    })

    this.listen('Runtime.exceptionThrown', (raw) => {
      const p = raw as { exceptionDetails?: { text?: string; exception?: { description?: string } } }
      const desc = p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'uncaught exception'
      this.errors.push(`exception: ${desc}`)
    })

    this.listen('Log.entryAdded', (raw) => {
      const p = raw as { entry?: { level?: string; text?: string; url?: string } }
      if (p.entry?.level === 'error') {
        this.consoleEntries.push({ type: 'error', text: p.entry.text ?? '' })
        this.errors.push(`log.error: ${p.entry.text ?? ''}`)
      }
    })

    this.listen('Network.requestWillBeSent', (raw) => {
      const p = raw as { request?: { url?: string; method?: string }; type?: string }
      this.networkEntries.push({
        url: p.request?.url ?? '',
        method: p.request?.method ?? 'GET',
        type: p.type ?? 'Other',
      })
    })

    this.listen('Network.loadingFailed', (raw) => {
      const p = raw as { errorText?: string; blockedReason?: string }
      if (p.errorText && p.errorText !== 'net::ERR_ABORTED') {
        this.errors.push(`network.failed: ${p.errorText}${p.blockedReason ? ` (${p.blockedReason})` : ''}`)
      }
    })

    this.listen('Page.javascriptDialogOpening', (raw) => {
      const p = raw as { message?: string; type?: string }
      this.dialogs.push(`${p.type ?? 'dialog'}: ${p.message ?? ''}`)
      this.errors.push(`unexpected dialog: ${p.type ?? 'dialog'} ${p.message ?? ''}`)
      void this.cdp.send('Page.handleJavaScriptDialog', { accept: false }, this.sessionId ?? undefined).catch(() => {})
    })

    this.listen('Page.loadEventFired', () => {
      const pending = this.loadResolvers.splice(0)
      for (const fn of pending) fn()
    })

    const sid = this.sessionId
    await this.cdp.send('Page.enable', {}, sid)
    await this.cdp.send('Runtime.enable', {}, sid)
    await this.cdp.send('Log.enable', {}, sid)
    await this.cdp.send('Network.enable', {}, sid)

    await this.cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    }, sid)

    await this.cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: theme }],
    }, sid)

    await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: DISABLE_ANIMATIONS_SCRIPT,
    }, sid)

    if (options.storageBlocked) {
      await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: STORAGE_BLOCK_SCRIPT,
      }, sid)
    }

    // each capture starts from no saved theme: a theme click in an earlier capture must not leak into this one.
    // Only for the first load, so a reload step still shows that the choice is kept.
    const fresh = await this.cdp.send<{ identifier?: string }>('Page.addScriptToEvaluateOnNewDocument', {
      source: CLEAR_SAVED_THEME_SCRIPT,
    }, sid)

    const url = pathToFileURL(filePath).href + (options.route ?? '')
    const loadPromise = this.waitForLoad(15_000)
    const start = performance.now()
    await this.cdp.send('Page.navigate', { url }, sid)
    await loadPromise
    if (fresh?.identifier) await this.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: fresh.identifier }, sid)
    const loadMs = Math.round(performance.now() - start)
    const firstDrawMs = await this.evaluate<number>('Math.round(window.__firstDraw || 0)').catch(() => 0)
    this.timing = { loadMs, firstDrawMs }
    await this.settle()
  }

  async checkFonts(): Promise<'plex' | 'fallback'> {
    const ok = await this.evaluate<boolean>(`(async () => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      if (!document.fonts || typeof document.fonts.check !== 'function') return false;
      return document.fonts.check('14px "IBM Plex Sans"') && document.fonts.check('14px "IBM Plex Mono"');
    })()`).catch(() => false)
    return ok ? 'plex' : 'fallback'
  }

  async run(steps: Step[]): Promise<void> {
    const sid = this.sessionId ?? undefined
    for (const step of steps) {
      if ('click' in step) {
        const pt = await this.resolveCenter(step.click)
        await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y }, sid)
        await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }, sid)
        await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }, sid)
      } else if ('hover' in step) {
        const pt = await this.resolveCenter(step.hover)
        await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y }, sid)
      } else if ('focus' in step) {
        const found = await this.focusElement(step.focus)
        if (!found) throw new Error(`step focus failed: element not found for ${step.focus}`)
      } else if ('key' in step) {
        const info = KEY_CODES[step.key] ?? { code: step.key, keyCode: step.key.length === 1 ? step.key.charCodeAt(0) : 0 }
        await this.cdp.send('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: step.key,
          code: info.code,
          windowsVirtualKeyCode: info.keyCode,
          nativeVirtualKeyCode: info.keyCode,
        }, sid)
        await this.cdp.send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: step.key,
          code: info.code,
          windowsVirtualKeyCode: info.keyCode,
          nativeVirtualKeyCode: info.keyCode,
        }, sid)
      } else if ('type' in step) {
        const found = await this.focusElement(step.type.selector)
        if (!found) throw new Error(`step type failed: element not found for ${step.type.selector}`)
        await this.cdp.send('Input.insertText', { text: step.type.text }, sid)
      } else if ('wait' in step) {
        const ms = Math.min(Math.max(0, step.wait), 2000)
        await Bun.sleep(ms)
      } else if ('reload' in step) {
        const loadPromise = this.waitForLoad(15_000)
        await this.cdp.send('Page.reload', {}, sid)
        await loadPromise
      }
      await this.settle()
    }
  }

  async settle(): Promise<{ settled: boolean }> {
    const ok = await this.evaluate<boolean>(`new Promise((resolve) => {
      const done = (flag) => resolve(flag);
      const startQuiet = () => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          let last = Date.now();
          const obs = new MutationObserver(() => { last = Date.now(); });
          obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
          const start = Date.now();
          const tick = () => {
            const now = Date.now();
            if (now - last >= 300) { obs.disconnect(); done(true); return; }
            if (now - start >= 5000) { obs.disconnect(); done(false); return; }
            setTimeout(tick, 50);
          };
          setTimeout(tick, 50);
        }));
      };
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(startQuiet, startQuiet);
      } else {
        startQuiet();
      }
    })`).catch(() => false)
    if (!ok) this.settled = false
    return { settled: ok }
  }

  async screenshot(full = false): Promise<Uint8Array> {
    const sid = this.sessionId ?? undefined
    const params: Record<string, unknown> = { format: 'png' }
    if (full) {
      const metrics = await this.cdp.send<{ contentSize: { width: number; height: number } }>('Page.getLayoutMetrics', {}, sid)
      params.captureBeyondViewport = true
      params.clip = {
        x: 0,
        y: 0,
        width: Math.max(1440, Math.ceil(metrics.contentSize.width)),
        height: Math.max(900, Math.ceil(metrics.contentSize.height)),
        scale: 1,
      }
    }
    const res = await this.cdp.send<{ data: string }>('Page.captureScreenshot', params, sid)
    return new Uint8Array(Buffer.from(res.data, 'base64'))
  }

  async evaluate<T = unknown>(expression: string): Promise<T> {
    const res = await this.cdp.send<{
      result?: { value?: T; description?: string; type?: string }
      exceptionDetails?: { text?: string; exception?: { description?: string } }
    }>('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, this.sessionId ?? undefined)
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'evaluate failed')
    }
    return res.result?.value as T
  }

  logs(): PageLogs {
    return {
      console: [...this.consoleEntries],
      errors: [...this.errors],
      network: [...this.networkEntries],
      dialogs: [...this.dialogs],
      timing: { ...this.timing },
      settled: this.settled,
    }
  }

  async close(): Promise<void> {
    for (const h of this.boundHandlers) {
      this.cdp.off(h.event, h.fn)
    }
    this.boundHandlers.length = 0
    if (this.targetId) {
      await this.cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {})
      this.targetId = null
      this.sessionId = null
    }
  }

  private listen(event: string, handler: (params: unknown) => void): void {
    const wrapped = (params: unknown, sid?: string): void => {
      if (sid && this.sessionId && sid !== this.sessionId) return
      handler(params)
    }
    this.boundHandlers.push({ event, fn: wrapped })
    this.cdp.on(event, wrapped)
  }

  private waitForLoad(timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.loadResolvers.indexOf(onLoad)
        if (idx >= 0) this.loadResolvers.splice(idx, 1)
        reject(new Error(`page load timeout after ${timeoutMs}ms`))
      }, timeoutMs)
      const onLoad = (): void => {
        clearTimeout(timer)
        resolve()
      }
      this.loadResolvers.push(onLoad)
    })
  }

  private selectorScript(selector: string): string {
    if (selector.startsWith('text=')) {
      const text = JSON.stringify(selector.slice(5))
      return `(() => {
        const target = ${text};
        const all = document.querySelectorAll('button, a, [role="tab"], [role="button"], summary, label, span, div, h1, h2, h3');
        for (const el of all) {
          if ((el.textContent || '').trim() === target) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) return el;
          }
        }
        return null;
      })()`
    }
    return `document.querySelector(${JSON.stringify(selector)})`
  }

  private async resolveCenter(selector: string): Promise<{ x: number; y: number }> {
    const pt = await this.evaluate<{ x: number; y: number } | null>(`(() => {
      const el = ${this.selectorScript(selector)};
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`)
    if (!pt) throw new Error(`element not found or hidden: ${selector}`)
    return pt
  }

  private async focusElement(selector: string): Promise<boolean> {
    return await this.evaluate<boolean>(`(() => {
      const el = ${this.selectorScript(selector)};
      if (!el || typeof el.focus !== 'function') return false;
      el.focus();
      return true;
    })()`)
  }
}
