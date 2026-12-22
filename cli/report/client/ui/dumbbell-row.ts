import { Dom } from '../../../viewer/client/dom'

export type DumbbellVerdict = 'better' | 'worse' | 'same'

export interface DumbbellRowInput {
  label: string
  sub?: string
  a: number
  b: number
  aText: string
  bText: string
  /** right end of the scale; both values are placed on 0..max */
  max: number
  verdict: DumbbellVerdict
  /** for example "78% fewer" or "+16 points" */
  verdictText: string
}

/** Before and after for one measure: A dot (muted), B dot (accent), joined by a line coloured by the verdict. */
export class DumbbellRow {
  static render(input: DumbbellRowInput): HTMLElement {
    const max = input.max > 0 ? input.max : Math.max(input.a, input.b, 1)
    const pa = DumbbellRow.pct(input.a, max)
    const pb = DumbbellRow.pct(input.b, max)
    const lo = Math.min(pa, pb)
    const hi = Math.max(pa, pb)
    const track = Dom.el('span', { class: 'tm-db-track', 'aria-hidden': 'true' },
      Dom.el('span', { class: `tm-db-line ${input.verdict}`, style: `left:${lo}%;width:${Math.max(0.5, hi - lo)}%` }),
      Dom.el('span', { class: 'tm-db-dot a', style: `left:${pa}%` }),
      Dom.el('span', { class: 'tm-db-dot b', style: `left:${pb}%` }),
      Dom.el('span', { class: 'tm-db-val a', style: `left:${pa}%` }, input.aText),
      Dom.el('span', { class: 'tm-db-val b', style: `left:${pb}%` }, input.bText))
    const head = Dom.el('span', { class: 'tm-db-head' }, Dom.el('span', { class: 'tm-db-name' }, input.label))
    if (input.sub) head.appendChild(Dom.el('span', { class: 'tm-db-sub' }, input.sub))
    const verdictWord = input.verdict === 'same' ? 'about the same' : input.verdict
    return Dom.el('div', {
      class: 'tm-db-row',
      'aria-label': `${input.label}: before ${input.aText}, after ${input.bText}, ${input.verdictText}, ${verdictWord}`,
    },
      head,
      track,
      Dom.el('span', { class: `tm-db-verdict ${input.verdict}` },
        Dom.el('span', { class: 'tm-db-vdot' }),
        Dom.el('span', { class: 'tm-db-vtext' }, input.verdictText),
        Dom.el('span', { class: 'tm-db-vword' }, verdictWord)))
  }

  private static pct(v: number, max: number): number {
    return Math.max(0, Math.min(100, (v / max) * 100))
  }
}
