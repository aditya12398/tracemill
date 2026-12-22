import { Dom } from '../../../viewer/client/dom'

export interface MeterRowInput {
  label: string
  sub?: string
  /** 0-100; null shows `missing` text in place of the meter */
  value: number | null
  /** text shown when value is null, for example "Not measured yet" */
  missing?: string
  /** 0-100 usual value; omitted when there is too little history */
  usual?: number | null
  /** draw the poor / needs work / good bands (only with 10+ scored tasks) */
  bands?: boolean
  selected?: boolean
  /** short anchor under the meter, for example "+3 vs usual" */
  delta?: string
  deltaTone?: 'good' | 'bad' | ''
  onSelect?: () => void
  /** stable hook for tests and the screenshot tool: renders as data-axis-select */
  key?: string
}

/** A single horizontal meter on a 0-100 track, with optional bands and a usual tick. */
export class MeterRow {
  static readonly POOR_BELOW = 50
  static readonly GOOD_FROM = 70

  static render(input: MeterRowInput): HTMLElement {
    const row = Dom.el(input.onSelect ? 'button' : 'div', {
      class: input.selected ? 'tm-meter-row selected' : 'tm-meter-row',
      ...(input.onSelect ? { type: 'button', 'aria-pressed': input.selected ? 'true' : 'false' } : {}),
      ...(input.key ? { 'data-axis-select': input.key } : {}),
    })
    const name = Dom.el('span', { class: 'tm-meter-name' }, input.label)
    const head = Dom.el('span', { class: 'tm-meter-head' }, name)
    if (input.sub) head.appendChild(Dom.el('span', { class: 'tm-meter-sub' }, input.sub))
    row.appendChild(head)
    if (input.value === null) {
      row.appendChild(Dom.el('span', { class: 'tm-meter-missing' }, input.missing ?? 'Not measured yet'))
      return MeterRow.wire(row, input)
    }
    const v = MeterRow.clamp(input.value)
    row.appendChild(Dom.el('span', { class: 'tm-meter-value' }, String(Math.round(v))))
    const track = Dom.el('span', { class: input.bands ? 'tm-meter-track banded' : 'tm-meter-track', 'aria-hidden': 'true' })
    if (input.bands) {
      track.appendChild(Dom.el('span', { class: 'tm-band poor', style: `width:${MeterRow.POOR_BELOW}%` }))
      track.appendChild(Dom.el('span', { class: 'tm-band mid', style: `width:${MeterRow.GOOD_FROM - MeterRow.POOR_BELOW}%` }))
      track.appendChild(Dom.el('span', { class: 'tm-band good', style: `width:${100 - MeterRow.GOOD_FROM}%` }))
    }
    if (input.usual !== undefined && input.usual !== null) {
      track.appendChild(Dom.el('span', { class: 'tm-meter-usual', style: `left:${MeterRow.clamp(input.usual)}%` }))
    }
    track.appendChild(Dom.el('span', { class: 'tm-meter-mark', style: `left:${v}%` }))
    const cell = Dom.el('span', { class: 'tm-meter-cell' }, track)
    if (input.delta) cell.appendChild(Dom.el('span', { class: `tm-meter-delta ${input.deltaTone ?? ''}`.trim() }, input.delta))
    row.appendChild(cell)
    row.setAttribute('aria-label', `${input.label} ${Math.round(v)} of 100${input.delta ? `, ${input.delta}` : ''}`)
    return MeterRow.wire(row, input)
  }

  static band(value: number): 'poor' | 'mid' | 'good' {
    if (value < MeterRow.POOR_BELOW) return 'poor'
    return value < MeterRow.GOOD_FROM ? 'mid' : 'good'
  }

  private static wire(row: HTMLElement, input: MeterRowInput): HTMLElement {
    if (input.onSelect) row.addEventListener('click', () => input.onSelect?.())
    return row
  }

  private static clamp(v: number): number {
    return Math.max(0, Math.min(100, v))
  }
}
