import { Dom } from '../../../viewer/client/dom'
import { Motion } from './motion'

export interface DotFieldOptions {
  yes: number
  no: number
  unsure: number
  perRow?: number
  label: string
}

export interface DotFieldHandle {
  el: HTMLElement
  play(): void
}

const DOT = 8
const GAP = 4
const PLAY_MS = 1500
const KINDS = ['good', 'bad', 'node'] as const

/** A field of dots that fills in, one per answer, in the order yes, no, unsure. */
export class DotField {
  static render(o: DotFieldOptions): DotFieldHandle {
    const perRow = o.perRow ?? 23
    const kinds: string[] = [
      ...Array<string>(Math.max(0, o.yes)).fill(KINDS[0]),
      ...Array<string>(Math.max(0, o.no)).fill(KINDS[1]),
      ...Array<string>(Math.max(0, o.unsure)).fill(KINDS[2]),
    ]
    const pitch = DOT + GAP
    const r = DOT / 2
    const cols = Math.max(1, Math.min(perRow, kinds.length))
    const width = cols * pitch - GAP
    const height = Math.max(1, Math.ceil(kinds.length / perRow)) * pitch - GAP
    const circles = kinds.map((_, i) => Dom.svg('circle', {
      cx: String((i % perRow) * pitch + r),
      cy: String(Math.floor(i / perRow) * pitch + r),
      r: String(r - 0.5),
      class: 'tm-dotfield-dot',
    }))
    const svg = Dom.svg('svg', {
      class: 'tm-dotfield-svg',
      width: String(width),
      height: String(height),
      viewBox: `0 0 ${width} ${height}`,
      'aria-hidden': 'true',
    }, ...circles)
    const counts = `${o.yes} yes, ${o.no} no, ${o.unsure} unsure`
    const wrap = Dom.el('div', { class: 'tm-dotfield', role: 'img', 'aria-label': o.label },
      svg,
      Dom.el('span', { class: 'tm-dotfield-counts' }, counts))

    let filled = 0
    let cancel: () => void = () => {}
    const paint = (upTo: number): void => {
      for (let i = 0; i < kinds.length; i++) {
        circles[i].setAttribute('class', i < upTo ? `tm-dotfield-dot ${kinds[i]}` : 'tm-dotfield-dot')
      }
      filled = upTo
    }
    const play = (): void => {
      cancel()
      paint(0)
      cancel = Motion.run(kinds.length, PLAY_MS, (i) => paint(Math.max(filled, i + 1)))
    }
    const replay = Dom.el('button', { type: 'button', class: 'tm-btn-link tm-dotfield-replay' }, 'Replay')
    replay.addEventListener('click', play)
    const el = Dom.el('div', { class: 'tm-dotfield-wrap' }, wrap, replay)
    return { el, play }
  }
}
