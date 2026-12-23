import type { Fact, FactId } from '../facts/fact'
import { ActivityLabel } from './activity-label'
import { CostWindow } from './cost-window'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { FactWords } from './words/fact-words'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { CostModel, type ActivityShare, type DayBar, type PerFinishedTask } from './cost-model'
import { ReportRouter } from './report-router'
import type { PageContext } from './page-registry'
import { AnswerHeader } from './ui/answer-header'
import { EmptyState } from './ui/empty-state'
import { NextLink } from './ui/next-link'
import { COST_V093_WORDS as W } from './words/cost-v093-words'

type Measure = 'time' | 'output' | 'calls'
type By = 'activity' | 'stage' | 'agent' | 'model'

interface Totals { thinking: number; waiting: number; other: number; total: number }

/** the strip is drawn on a fixed 1000-unit width, so it fills the page at a steady height whatever the day count */
const STRIP_W = 1000
const MAX_BAR = 28
const PLOT_H = 110
const AXIS_H = 18
/** room on the left for the y axis labels */
const GUTTER = 64
/** a column at least this wide fits a date such as "14 Dec" under its bar */
const LABEL_ROOM = 56
const TOP_STEPS = 3
const COSTLY_MODE = 'cost'
const SHOWN_FROM = 5
const PLACEHOLDER_MODELS = new Set(['unknown', '<synthetic>'])

/** Compare → Cost (v0.9.3): where the tokens and time went, by day and by activity. */
export class CompareCostPage {
  private static readonly measures = new WeakMap<object, Measure>()
  private static readonly bys = new WeakMap<object, By>()

  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    if (ctx.events.length === 0) {
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody }))
      return
    }

    const measure = CompareCostPage.measures.get(ctx.state) ?? 'time'
    const by = CompareCostPage.bys.get(ctx.state) ?? 'activity'
    // the same window the cost facts use
    const { from, to, events } = CostWindow.of(ctx.events)
    const facts = FactsView.of(ctx)
    const prevEvents = CompareCostPage.previous(ctx, from, to - from)

    const config = ctx.data.config
    const bars = CostModel.days(events, from, to, config)
    const totals = CompareCostPage.totals(bars)
    const perTask = CostModel.perFinishedTask(events, config)
    const prevTask = prevEvents.length > 0 ? CostModel.perFinishedTask(prevEvents, config) : null
    const { shares, omittedCalls, noNamedModel } = CompareCostPage.cleanShares(CostModel.activities(events, measure, by, config), measure, by)

    const root = Dom.el('section', { class: 'tm-compare-cost' })
    host.appendChild(root)
    root.appendChild(AnswerHeader.render({
      question: W.question,
      headline: CompareCostPage.headline(facts, perTask, prevTask),
      sub: W.sub(Format.duration(totals.total), bars.length, CompareCostPage.pauses(events)),
    }))
    root.appendChild(CompareCostPage.switches(host, ctx, measure, by))

    root.appendChild(CompareCostPage.daysSection(bars))
    root.appendChild(Dom.el('div', { class: 'tm-cost-rule' }))

    root.appendChild(Dom.el('div', { class: 'tm-cost-cols' },
      CompareCostPage.listSection(shares, measure, by, omittedCalls, noNamedModel),
      Dom.el('div', {},
        CompareCostPage.perTaskBlock(perTask, prevTask),
        CompareCostPage.waitingBlock(totals, facts),
        ...CompareCostPage.costlyBlock(ctx))))

    root.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('compare', 'runs'))))
  }

  private static switches(host: HTMLElement, ctx: PageContext, measure: Measure, by: By): HTMLElement {
    const choice = (control: string, label: string, active: boolean, pick: () => void): HTMLElement => {
      const btn = Dom.el('button', {
        type: 'button',
        class: active ? 'tm-cost-switch-btn active' : 'tm-cost-switch-btn',
        'data-control': control,
        'aria-pressed': String(active),
      }, label)
      btn.addEventListener('click', () => {
        pick()
        CompareCostPage.render(host, ctx)
      })
      return btn
    }
    return Dom.el('div', {},
      Dom.el('p', { class: 'tm-cost-switch' }, W.measureLabel, ' ',
        ...W.measures.map(([id, label]) => choice(`cost-measure:${id}`, label, id === measure,
          () => CompareCostPage.measures.set(ctx.state, id as Measure)))),
      Dom.el('p', { class: 'tm-cost-switch' }, W.byLabel, ' ',
        ...W.byOptions.map(([id, label]) => choice(`cost-by:${id}`, label, id === by,
          () => CompareCostPage.bys.set(ctx.state, id as By)))))
  }

  private static daysSection(bars: DayBar[]): HTMLElement {
    const busiest = bars.reduce((best, b) => (CompareCostPage.dayTotal(b) > CompareCostPage.dayTotal(best) ? b : best), bars[0])
    const emptyDays = bars.filter((b) => CompareCostPage.dayTotal(b) === 0).length
    const table = Dom.el('table', { class: 'tm-table' },
      Dom.el('thead', {}, Dom.el('tr', {}, ...W.dayHeaders.map((h) => Dom.el('th', {}, h)))),
      // a day with no sessions says so in one cell, not four zeros
      Dom.el('tbody', {}, ...bars.map((b) => CompareCostPage.dayTotal(b) === 0
        ? Dom.el('tr', {}, Dom.el('td', { class: 'tm-mono' }, W.dayLabel(b.day, W.months)), Dom.el('td', { class: 'tm-muted', colspan: '4' }, W.noSessions))
        : Dom.el('tr', {},
        Dom.el('td', { class: 'tm-mono' }, W.dayLabel(b.day, W.months)),
        Dom.el('td', { class: 'tm-mono' }, Format.duration(b.thinkingMs)),
        Dom.el('td', { class: 'tm-mono' }, Format.duration(b.waitingMs)),
        Dom.el('td', { class: 'tm-mono' }, Format.duration(b.otherMs)),
        Dom.el('td', { class: 'tm-mono' }, Format.duration(CompareCostPage.dayTotal(b)))))))
    return Dom.el('section', {},
      Dom.el('h3', { class: 'tm-cost-h' }, W.dayTitle),
      CompareCostPage.strip(bars),
      Dom.el('p', { class: 'tm-cost-legend' },
        Dom.el('span', {}, Dom.el('span', { class: 'tm-cost-dot tm-cost-thinking', 'aria-hidden': 'true' }), W.legend.thinking),
        Dom.el('span', {}, Dom.el('span', { class: 'tm-cost-dot tm-cost-waiting', 'aria-hidden': 'true' }), W.legend.waiting),
        Dom.el('span', {}, Dom.el('span', { class: 'tm-cost-dot tm-cost-other', 'aria-hidden': 'true' }), W.legend.other)),
      Dom.el('p', { class: 'tm-cost-busiest' },
        W.busiest(W.dayLabel(busiest.day, W.months), Format.duration(CompareCostPage.dayTotal(busiest)), emptyDays)),
      Dom.el('details', { class: 'tm-cost-details' }, Dom.el('summary', {}, W.tableToggle), table))
  }

  private static strip(bars: DayBar[]): SVGElement {
    const totals = bars.map((b) => CompareCostPage.dayTotal(b))
    const max = Math.max(1, ...totals)
    const height = PLOT_H + AXIS_H
    const col = (STRIP_W - GUTTER) / Math.max(1, bars.length)
    const bar = Math.min(MAX_BAR, col * 0.7)
    const groups = bars.map((b, i) => CompareCostPage.dayGroup(b, i, max, col, bar))
    const last = bars.length - 1
    const busiest = totals.indexOf(Math.max(...totals))
    // every day when each column has room for its date; otherwise the first and last day,
    // the busiest day, and every 7th day that does not crowd the busiest
    const roomy = col >= LABEL_ROOM
    const near = (i: number): boolean => i !== busiest && Math.abs(i - busiest) * col < 60
    const labels = bars
      .map((b, i) => ({ b, i }))
      .filter(({ i }) => roomy || i === busiest || ((i === 0 || i === last || i % 7 === 0) && !near(i)))
      .map(({ b, i }) => Dom.svg('text', {
        class: 'tm-cost-axis',
        x: String(GUTTER + (i === 0 ? i * col + (col - bar) / 2 : i === last ? i * col + (col + bar) / 2 : i * col + col / 2)),
        y: String(height - 4),
        'text-anchor': i === 0 ? 'start' : i === last ? 'end' : 'middle',
      }, document.createTextNode(W.dayLabel(b.day, W.months))))
    // y axis: 0 at the base and the tallest day's time at the top
    const yAxis = [
      Dom.svg('line', { class: 'tm-cost-yline', x1: String(GUTTER - 6), x2: String(GUTTER - 6), y1: '0', y2: String(PLOT_H) }),
      Dom.svg('text', { class: 'tm-cost-axis tm-cost-yaxis', x: String(GUTTER - 10), y: '10', 'text-anchor': 'end' }, document.createTextNode(Format.duration(max))),
      Dom.svg('text', { class: 'tm-cost-axis tm-cost-yaxis', x: String(GUTTER - 10), y: String(PLOT_H), 'text-anchor': 'end' }, document.createTextNode('0')),
    ]
    return Dom.svg('svg', {
      class: 'tm-cost-strip',
      viewBox: `0 0 ${STRIP_W} ${height}`,
      role: 'img',
      'aria-label': W.dayTitle,
    }, ...yAxis, ...groups, ...labels)
  }

  private static dayGroup(b: DayBar, i: number, max: number, col: number, bar: number): SVGElement {
    const x = String(GUTTER + i * col + (col - bar) / 2)
    const tip = CompareCostPage.dayTotal(b) === 0
      ? W.emptyDayTip(W.dayLabel(b.day, W.months))
      : W.dayTip(W.dayLabel(b.day, W.months), Format.duration(b.thinkingMs), Format.duration(b.waitingMs), Format.duration(b.otherMs))
    const nodes: SVGElement[] = [Dom.svg('title', {}, document.createTextNode(tip))]
    if (CompareCostPage.dayTotal(b) === 0) {
      nodes.push(Dom.svg('rect', { class: 'tm-cost-stub', x, y: String(PLOT_H - 1), width: String(bar), height: '1' }))
    }
    let bottom = PLOT_H
    const segments: Array<['thinking' | 'waiting' | 'other', number]> = [['thinking', b.thinkingMs], ['waiting', b.waitingMs], ['other', b.otherMs]]
    for (const [kind, ms] of segments) {
      if (ms <= 0) continue
      const h = Math.max(1, (ms / max) * PLOT_H)
      bottom -= h
      nodes.push(Dom.svg('rect', { class: `tm-cost-seg tm-cost-${kind}`, x, y: String(bottom), width: String(bar), height: String(h) }))
    }
    return Dom.svg('g', { class: 'tm-cost-day', 'data-day': b.day }, ...nodes)
  }

  private static listSection(shares: ActivityShare[], measure: Measure, by: By, omittedCalls: number, noNamedModel: boolean): HTMLElement {
    const value = (s: ActivityShare): number => (measure === 'time' ? s.ms : measure === 'output' ? s.output : s.calls)
    const text = (s: ActivityShare): string => (measure === 'time' ? Format.duration(s.ms) : measure === 'output' ? Format.count(s.output) : Format.thousands(s.calls))
    if (measure === 'output' && shares.every((s) => s.output === 0)) {
      return Dom.el('section', {}, Dom.el('h3', { class: 'tm-cost-h' }, W.listHeading(W.measureNoun[measure], W.byNoun[by])), Dom.el('p', { class: 'tm-cost-note' }, W.notMeasured))
    }
    const top = shares.length > 0 ? value(shares[0]) : 0
    const rows = shares.map((s, i) => Dom.el('div', { class: i === 0 ? 'tm-cost-row tm-cost-top' : 'tm-cost-row' },
      Dom.el('span', { class: 'tm-cost-name' }, CompareCostPage.label(s.name, by)),
      Dom.el('span', { class: 'tm-cost-track' },
        Dom.el('span', { class: 'tm-cost-bar', style: `width:${top === 0 ? 0 : Math.round((value(s) / top) * 100)}%;` })),
      Dom.el('span', { class: 'tm-cost-num' }, text(s)),
      Dom.el('span', { class: 'tm-cost-share' }, `${Math.round(s.share * 100)}%`)))
    const table = Dom.el('table', { class: 'tm-table' },
      Dom.el('thead', {}, Dom.el('tr', {}, ...W.activityHeaders.map((h) => Dom.el('th', {}, h)))),
      Dom.el('tbody', {}, ...shares.map((s) => Dom.el('tr', {},
        Dom.el('td', {}, CompareCostPage.label(s.name, by)),
        Dom.el('td', { class: 'tm-mono' }, text(s)),
        Dom.el('td', { class: 'tm-mono' }, `${Math.round(s.share * 100)}%`)))))
    return Dom.el('section', {},
      Dom.el('h3', { class: 'tm-cost-h' }, W.listHeading(W.measureNoun[measure], W.byNoun[by])),
      ...(measure === 'time' ? [Dom.el('p', { class: 'tm-cost-note' }, W.timeSharesNote)] : []),
      ...rows,
      ...CompareCostPage.modelNote(omittedCalls, noNamedModel),
      Dom.el('details', { class: 'tm-cost-details' }, Dom.el('summary', {}, W.tableToggle), table))
  }

  private static perTaskBlock(perTask: PerFinishedTask | null, prevTask: PerFinishedTask | null): HTMLElement {
    const children: Array<HTMLElement | string> = [Dom.el('h3', { class: 'tm-cost-h' }, W.perTaskTitle)]
    if (!perTask) return Dom.el('section', {}, ...children)
    if (perTask.output === 0) {
      children.push(Dom.el('p', { class: 'tm-cost-note' }, W.notMeasured))
      return Dom.el('section', {}, ...children)
    }
    const k = Math.round(perTask.perTask)
    if (perTask.finished < SHOWN_FROM) {
      children.push(Dom.el('p', { class: 'tm-cost-note' }, W.fewTasks(Format.count(Math.round(perTask.perAnyTask)), perTask.tasks)))
      return Dom.el('section', {}, ...children)
    }
    children.push(Dom.el('p', { class: 'tm-cost-big' }, W.perTaskBig(Format.count(k))))
    const anchor = CompareCostPage.anchor(k, prevTask)
    if (anchor) children.push(anchor)
    children.push(Dom.el('p', { class: 'tm-cost-note' }, W.basedOn(perTask.finished)))
    return Dom.el('section', {}, ...children)
  }

  private static anchor(now: number, prevTask: PerFinishedTask | null): HTMLElement | null {
    if (!prevTask || prevTask.finished < SHOWN_FROM || prevTask.perTask <= 0) return null
    const before = Math.round(prevTask.perTask)
    const prev = Format.count(before)
    const pct = Math.round((Math.abs(now - before) / before) * 100)
    if (now < before) return Dom.el('p', { class: 'tm-cost-anchor good' }, W.lastPeriodLess(prev, pct))
    if (now > before) return Dom.el('p', { class: 'tm-cost-anchor bad' }, W.lastPeriodMore(prev, pct))
    return Dom.el('p', { class: 'tm-cost-anchor' }, W.lastPeriodSame(prev))
  }

  private static waitingBlock(totals: Totals, facts: ReadonlyMap<FactId, Fact>): HTMLElement {
    return Dom.el('section', {},
      Dom.el('h3', { class: 'tm-cost-h' }, W.waitingTitle),
      FactText.el('p', { class: 'tm-cost-note' }, FactWords.waitingBody(Format.duration(totals.waiting)), facts))
  }

  private static costlyBlock(ctx: PageContext): HTMLElement[] {
    const mode = ctx.data.failureModes.find((m) => m.id === COSTLY_MODE)
    if (!mode) return []
    const items = mode.sampleEvents.slice(0, TOP_STEPS).map((s) => {
      const event = ctx.events.find((e) => e.id === s.id)
      const tokens = event && event.tokens.output > 0 ? ` · ${W.tokensOut(Format.count(event.tokens.output))}` : ''
      return Dom.el('li', {}, Dom.el('span', { class: 'tm-cost-num' }, `${s.target || s.tool}${tokens}`))
    })
    return [Dom.el('section', {},
      Dom.el('h3', { class: 'tm-cost-h' }, W.costlyTitle),
      Dom.el('p', { class: 'tm-cost-note' }, W.costlyNote),
      Dom.el('ul', { class: 'tm-cost-steps' }, ...items),
      Dom.el('a', { class: 'tm-cost-link', href: ReportRouter.link('problems', 'causes', 'cost') }, W.openCauses))]
  }

  /** events in the same-length window before this one, only from the same project */
  private static previous(ctx: PageContext, from: number, span: number): ProcessEvent[] {
    const other = ctx.data.other
    if (!other || other.caseName !== ctx.data.caseName || span <= 0) return []
    return other.events.filter((e) => e.ts >= from - span && e.ts < from)
  }

  /** pauses with nothing logged, said apart from the total; null when there are none */
  private static pauses(events: ProcessEvent[]): string | null {
    const ms = CostModel.pausesMs(events)
    return ms > 0 ? Format.duration(ms) : null
  }

  private static totals(bars: DayBar[]): Totals {
    const t: Totals = { thinking: 0, waiting: 0, other: 0, total: 0 }
    for (const b of bars) {
      t.thinking += b.thinkingMs
      t.waiting += b.waitingMs
      t.other += b.otherMs
    }
    t.total = t.thinking + t.waiting + t.other
    return t
  }

  private static headline(facts: ReadonlyMap<FactId, Fact>, perTask: PerFinishedTask | null, prevTask: PerFinishedTask | null): Node[] {
    let text = FactWords.costHeadline(facts.get('time.thinkingShare')?.value ?? null, facts.get('time.waitingShare')?.value ?? null)
    if (perTask && perTask.output > 0 && perTask.finished >= SHOWN_FROM) {
      const k = Math.round(perTask.perTask)
      let change = ''
      if (prevTask && prevTask.finished >= SHOWN_FROM && Math.round(prevTask.perTask) > 0 && k !== Math.round(prevTask.perTask)) {
        change = W.changeClause(k < Math.round(prevTask.perTask) ? 'down' : 'up', Format.count(Math.round(prevTask.perTask)))
      }
      text += W.perTaskClause(Format.count(k), change)
    }
    return FactText.nodes(text, facts)
  }

  /** hides zero-usage unknown and synthetic model rows when a named model exists (old cleanRows behaviour) */
  private static cleanShares(shares: ActivityShare[], measure: Measure, by: By): { shares: ActivityShare[]; omittedCalls: number; noNamedModel: boolean } {
    if (by !== 'model') return { shares, omittedCalls: 0, noNamedModel: false }
    if (!shares.some((s) => !PLACEHOLDER_MODELS.has(s.name))) return { shares, omittedCalls: 0, noNamedModel: true }
    let omittedCalls = 0
    const kept = shares.filter((s) => {
      if (PLACEHOLDER_MODELS.has(s.name) && s.output === 0 && s.ms === 0) {
        omittedCalls += s.calls
        return false
      }
      return true
    })
    const value = (s: ActivityShare): number => (measure === 'time' ? s.ms : measure === 'output' ? s.output : s.calls)
    const total = kept.reduce((sum, s) => sum + value(s), 0)
    return {
      shares: kept.map((s) => ({ ...s, share: total === 0 ? 0 : value(s) / total })),
      omittedCalls,
      noNamedModel: false,
    }
  }

  private static modelNote(omittedCalls: number, noNamedModel: boolean): HTMLElement[] {
    if (noNamedModel) return [Dom.el('p', { class: 'tm-muted', style: 'font-size:12px;margin-top:10px;' }, W.noModelsNote)]
    if (omittedCalls > 0) return [Dom.el('p', { class: 'tm-muted', style: 'font-size:12px;margin-top:10px;' }, W.omittedUnrecordedModels(omittedCalls))]
    return []
  }

  private static dayTotal(b: DayBar): number {
    return b.thinkingMs + b.waitingMs + b.otherMs
  }

  private static label(name: string, by: By): string {
    if (by === 'model' && name === 'unknown') return W.unrecordedModel
    if (by !== 'activity') return name
    const waiting = W.waitingLabels[name]
    if (waiting) return waiting
    return ActivityLabel.plain(name)
  }
}
