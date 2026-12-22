import { Dom } from '../../../viewer/client/dom'
import { Motion } from './motion'

export type TerminalTone = 'ink' | 'muted' | 'good' | 'bad' | 'accent'
export interface TerminalSegment { text: string; tone: TerminalTone }
export interface TerminalOptions {
  title: string
  lines: TerminalSegment[][]
  action?: HTMLElement
}
export interface TerminalHandle {
  el: HTMLElement
  play(): void
}

const CHARS_PER_SECOND = 40
const MAX_MS = 3000

/** The dark terminal panel (the one approved exception to no-boxes). All text is in the DOM from the start; typing only reveals it. */
export class TerminalPanel {
  static render(o: TerminalOptions): TerminalHandle {
    // each segment is split into a shown part and a not-yet-shown part; together they always hold the full text
    const parts: Array<{ on: HTMLElement; off: HTMLElement; text: string }> = []
    const lineEls = o.lines.map((segments) => {
      const kids = segments.map((s) => {
        const on = Dom.el('span', { class: 'tm-term-on' }, s.text)
        const off = Dom.el('span', { class: 'tm-term-off' })
        parts.push({ on, off, text: s.text })
        return Dom.el('span', { class: `tm-term-seg ${s.tone}` }, on, off)
      })
      return Dom.el('div', { class: 'tm-term-line' }, ...kids)
    })
    const bar = Dom.el('div', { class: 'tm-term-bar' },
      Dom.el('span', { class: 'tm-term-dot', 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-term-dot', 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-term-dot', 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-term-title' }, o.title))
    const kids: HTMLElement[] = [bar, Dom.el('div', { class: 'tm-term-body' }, ...lineEls)]
    if (o.action) kids.push(Dom.el('div', { class: 'tm-term-action' }, o.action))
    const el = Dom.el('div', { class: 'tm-term' }, ...kids)
    const actionEl = o.action ? el.children[el.children.length - 1] as HTMLElement : null

    const total = parts.reduce((n, p) => n + p.text.length, 0)
    const reveal = (chars: number): void => {
      let left = chars
      for (const p of parts) {
        const n = Math.max(0, Math.min(p.text.length, left))
        left -= n
        p.on.textContent = p.text.slice(0, n)
        p.off.textContent = p.text.slice(n)
      }
    }
    let cancel: () => void = () => {}
    const play = (): void => {
      cancel()
      if (total === 0) return
      if (!Motion.reduced()) {
        reveal(0)
        actionEl?.setAttribute('data-wait', '')
      }
      cancel = Motion.run(total, Math.min(MAX_MS, (total / CHARS_PER_SECOND) * 1000), (i) => {
        reveal(i + 1)
        if (i + 1 >= total) actionEl?.removeAttribute('data-wait')
      })
    }
    return { el, play }
  }
}
