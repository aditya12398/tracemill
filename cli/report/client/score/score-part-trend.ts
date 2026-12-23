import type { AxisId } from '../../../score/axis-id'
import { WeekKey } from '../../../score/week-key'
import { Dom } from '../../../viewer/client/dom'
import type { ReportData } from '../../report-data'
import { SCORE_PAGE_WORDS } from '../words/score-words'
import { SCORE_V093_WORDS as W } from '../words/score-v093-words'
import { ScoreWeeks } from './score-weeks'

/** One part's score week by week, with the tasks behind each week, and the same as a table. */
export class ScorePartTrend {
  private static readonly W = 280
  private static readonly H = 120
  /** room under the plot for the week dates, and under them for each week's task count */
  private static readonly DATES = 16
  private static readonly COUNTS = 14
  private static readonly PAD = 16
  /** the least space between two named weeks, and between two values */
  private static readonly LABEL_ROOM = 70
  private static readonly VALUE_ROOM = 36
  /** room on the right for the 70 and 50 labels */
  private static readonly RIGHT = 26

  static render(data: ReportData, axis: AxisId, label: string): HTMLElement {
    const wrap = Dom.el('div', { class: 'tm-score-trend' })
    wrap.appendChild(Dom.el('h3', {}, `${W.trendHeading}: ${label}`))
    const weeks = ScorePartTrend.weeks(data, axis)
    if (weeks.length < W.trendMinWeeks) {
      wrap.appendChild(Dom.el('p', {}, W.trendNote(weeks.length)))
      return wrap
    }
    const { W: width, H: height, PAD: pad, RIGHT: right } = ScorePartTrend
    const xAt = (i: number): number => pad + (i / (weeks.length - 1)) * (width - 2 * pad - right)
    const yAt = (v: number): number => pad + ((100 - v) / 100) * (height - 2 * pad)
    const refs = [70, 50]
    // when weeks sit closer than their labels are wide, only every k-th is named, counted back from the newest; the table has them all
    const gap = xAt(1) - xAt(0)
    const named = (i: number, room: number): boolean => (weeks.length - 1 - i) % Math.ceil(room / gap) === 0
    wrap.appendChild(Dom.svg('svg', { viewBox: `0 0 ${width} ${height + ScorePartTrend.DATES + ScorePartTrend.COUNTS}`, class: 'tm-score-trend-svg', role: 'img', 'aria-label': `${label} by week` },
      ...refs.map((v) => Dom.svg('line', { x1: String(pad), x2: String(width - pad - right), y1: String(yAt(v)), y2: String(yAt(v)), class: 'tm-score-ref' })),
      ...refs.map((v) => Dom.svg('text', { x: String(width - pad - right + 6), y: String(yAt(v) + 3), class: 'tm-score-ref-label' }, document.createTextNode(String(v)))),
      Dom.svg('polyline', { points: weeks.map((w, i) => `${xAt(i)},${yAt(w.value)}`).join(' '), class: 'tm-score-trend-line', fill: 'none' }),
      ...weeks.flatMap((w, i) => {
        const y = yAt(w.value)
        const anchor = i === 0 ? 'start' : i === weeks.length - 1 ? 'end' : 'middle'
        const text = (at: number, className: string, value: string): SVGElement =>
          Dom.svg('text', { x: String(xAt(i)), y: String(at), 'text-anchor': anchor, class: className }, document.createTextNode(value))
        return [
          Dom.svg('circle', { cx: String(xAt(i)), cy: String(y), r: '3', class: 'tm-score-trend-dot' }),
          ...(named(i, ScorePartTrend.VALUE_ROOM) ? [text(ScorePartTrend.valueY(y, refs.map(yAt)), 'tm-score-trend-val', String(Math.round(w.value)))] : []),
          ...(named(i, ScorePartTrend.LABEL_ROOM) ? [
            text(height + ScorePartTrend.DATES - 4, 'tm-score-trend-date', w.date),
            text(height + ScorePartTrend.DATES + ScorePartTrend.COUNTS - 4, 'tm-score-trend-n', ScorePartTrend.tasks(w.n)),
          ] : []),
        ]
      })))
    wrap.appendChild(ScorePartTrend.table(weeks, label))
    return wrap
  }

  private static weeks(data: ReportData, axis: AxisId): Array<{ date: string; value: number; n: number }> {
    return Object.keys(data.scoresByScope.week).sort().flatMap((key) => {
      const found = data.scoresByScope.week[key]?.axes.find((a) => a.axis === axis)
      const start = WeekKey.start(key)
      if (!found || found.score === null) return []
      return [{ date: start === null ? key : ScoreWeeks.date(start), value: found.score, n: found.n }]
    })
  }

  private static table(weeks: Array<{ date: string; value: number; n: number }>, label: string): HTMLElement {
    const { week, tasks } = SCORE_PAGE_WORDS.trendColumns
    return Dom.el('details', { class: 'tm-details' },
      Dom.el('summary', {}, SCORE_PAGE_WORDS.showTable),
      Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, Dom.el('th', {}, week), Dom.el('th', {}, label), Dom.el('th', {}, tasks))),
        Dom.el('tbody', {}, ...weeks.map((w) => Dom.el('tr', {},
          Dom.el('td', { class: 'tm-mono' }, w.date),
          Dom.el('td', { class: 'tm-mono' }, String(Math.round(w.value))),
          Dom.el('td', { class: 'tm-mono' }, String(w.n)))))))
  }

  /** a value's baseline: above the point, else below, keeping its middle (baseline − 4) at least 6 from each reference line */
  private static valueY(y: number, refs: number[]): number {
    const clear = (ty: number): number => Math.min(...refs.map((r) => Math.abs(ty - 4 - r)))
    const options = [y - 8, y + 14, y - 14, y + 20].filter((ty) => ty - 10 >= 0)
    return options.find((ty) => clear(ty) >= 6) ?? options.sort((a, b) => clear(b) - clear(a))[0] ?? y + 14
  }

  private static tasks(n: number): string {
    return `${n} ${n === 1 ? 'task' : 'tasks'}`
  }
}
