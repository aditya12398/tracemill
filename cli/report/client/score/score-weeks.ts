import { WeekKey } from '../../../score/week-key'
import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import type { AppliedRule } from '../../../../hooks/process/analysis/rule-effect'
import type { ReportData } from '../../report-data'
import { SCORE_PAGE_WORDS as W } from '../words/score-words'

interface Week {
  start: number
  score: number
  tasks: number
}

/** The score week by week, as the scorer gave it, with each applied rule marked on its date. */
export class ScoreWeeks {
  /** how many dates and values fit on the line before some are left out */
  private static readonly DATES = 7
  private static readonly VALUES = 14
  /** the least height of the scale, in points, so that a level line does not look like a swing */
  private static readonly MIN_SPAN = 8

  static render(data: ReportData, mixedWeek: string | null): HTMLElement {
    const weeks = ScoreWeeks.weeks(data)
    const head = Dom.el('div', { class: 'tm-wk-head' }, Dom.el('h2', { class: 'tm-h2' }, W.weeksHeading))
    if (mixedWeek !== null) head.appendChild(Dom.el('p', { class: 'tm-muted tm-wk-mixed' }, W.mixedWeek(mixedWeek)))
    const wrap = Dom.el('section', { class: 'tm-wk' }, head)
    if (weeks.length < 2) {
      wrap.appendChild(Dom.el('p', { class: 'tm-muted' }, W.weeksTooFew(weeks.length)))
    } else {
      wrap.appendChild(ScoreWeeks.chart(weeks, data.applied ?? []))
    }
    return wrap
  }

  /** "7 Dec", the date format every report page uses */
  static date(ts: number): string {
    return Format.dayTime(ts).replace(/ \d\d:\d\d$/, '')
  }

  private static weeks(data: ReportData): Week[] {
    return Object.keys(data.scoresByScope.week).sort().flatMap((key) => {
      const result = data.scoresByScope.week[key]
      const start = WeekKey.start(key)
      return result && result.composite !== null && start !== null ? [{ start, score: result.composite, tasks: result.counts.inScope }] : []
    })
  }

  private static chart(weeks: Week[], rules: AppliedRule[]): HTMLElement {
    const scores = weeks.map((w) => w.score)
    const high = Math.min(100, Math.max(...scores) + 0.5)
    const low = Math.max(0, Math.min(Math.min(...scores) - 1, high - ScoreWeeks.MIN_SPAN))
    const x = (i: number): number => (i / (weeks.length - 1)) * 100
    const y = (v: number): number => ((high - v) / (high - low)) * 100
    /** when not all fit, every k-th is named, counted back from the newest */
    const named = (i: number, room: number): boolean => (weeks.length - 1 - i) % Math.ceil(weeks.length / room) === 0

    const plot = Dom.el('div', { class: 'tm-wk-plot' })
    plot.appendChild(Dom.svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'tm-wk-svg', 'aria-hidden': 'true' },
      Dom.svg('polyline', { points: weeks.map((w, i) => `${x(i)},${y(w.score)}`).join(' '), class: 'tm-wk-line', fill: 'none', 'vector-effect': 'non-scaling-stroke' })))
    const axis = Dom.el('div', { class: 'tm-wk-axis' })
    weeks.forEach((week, i) => {
      const date = ScoreWeeks.date(week.start)
      const hint = W.hints.week(date, Math.round(week.score), week.tasks)
      const newest = i === weeks.length - 1
      // above a peak or a level stretch, below a dip
      const dip = week.score < (weeks[i - 1]?.score ?? -1) && week.score < (weeks[i + 1]?.score ?? -1)
      plot.appendChild(Dom.el('span', { class: newest ? 'tm-wk-dot newest' : 'tm-wk-dot', tabindex: '0', title: hint, 'aria-label': hint, role: 'img', style: `left:${x(i)}%;top:${y(week.score)}%` }))
      if (!named(i, ScoreWeeks.VALUES)) return
      const place = i === 0 ? 'first' : dip ? 'below' : 'above'
      plot.appendChild(Dom.el('span', { class: `tm-wk-value ${place}${newest ? ' newest' : ''}`, title: hint, style: `left:${x(i)}%;top:${y(week.score)}%` }, String(Math.round(week.score))))
      if (named(i, ScoreWeeks.DATES)) axis.appendChild(Dom.el('span', { class: 'tm-wk-date', style: `left:${x(i)}%` }, date))
    })

    const marked = [...rules].sort((a, b) => a.ts - b.ts)
    marked.forEach((rule, i) => {
      const at = ScoreWeeks.position(weeks, rule.ts)
      const label = W.ruleAdded(ScoreWeeks.date(rule.ts))
      const mark = Dom.el('span', { class: at > 70 ? 'tm-wk-rule right' : 'tm-wk-rule', tabindex: '0', title: `${W.hints.ruleAdded} ${rule.text}`, style: `left:${at}%` })
      // only the newest is written out; the others say their date on hover
      if (i === marked.length - 1) mark.appendChild(Dom.el('span', { class: 'tm-wk-rule-label' }, label))
      else mark.setAttribute('aria-label', label)
      plot.appendChild(mark)
    })
    return Dom.el('div', { class: 'tm-wk-chart' }, plot, axis)
  }

  /** where a time falls between the weeks' points, 0 to 100 */
  private static position(weeks: Week[], ts: number): number {
    let i = 0
    while (i < weeks.length - 1 && weeks[i + 1]!.start <= ts) i++
    if (i === weeks.length - 1) return 100
    const frac = Math.max(0, (ts - weeks[i]!.start) / (weeks[i + 1]!.start - weeks[i]!.start))
    return ((i + frac) / (weeks.length - 1)) * 100
  }
}
