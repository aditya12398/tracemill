import { StageInferrer } from '../../../hooks/process/stages/stage-inferrer'
import { Dom } from './dom'
import { Format } from './format'
import type { ViewerData } from './graph-view'
import type { CompareMeasure, StatePatch, ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison, type FlagInputBase, type RunExtras, type RunSummary } from '../../../hooks/process/analysis/comparison'
import type { ProcessEvent } from '../../../hooks/process/event'

export interface RunChoice { id: string; label: string; start: number }

const DASH = '–'
const NO_CHANGE = 5
const BAR_MAX = 300
const BAR_MIN = 2
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MEASURES: [CompareMeasure, string][] = [['time', 'Active time'], ['output', 'Output tokens'], ['loops', 'Loops']]
const LEGEND = 'Green is lower than run A, red is higher. Stages that exist in only one run show a dash.'

type Tone = 'good' | 'bad' | 'warn' | 'same' | ''
interface Change { text: string; tone: Tone }
interface Side { summary: RunSummary; extras: RunExtras }
interface Cell { ms: number; output: number; loops: number }

export class CompareView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const runs = CompareView.runs(this.data.events)
    if (runs.length === 0) {
      into.appendChild(Dom.el('p', { class: 'empty' }, 'No runs in this log.'))
      return
    }
    const root = Dom.el('section', { class: 'compare-view' })
    into.appendChild(root)
    if (runs.length === 1) {
      root.appendChild(Dom.el('p', { class: 'empty' }, 'Only one run in this log. Build the viewer with --compare <case> to add a second.'))
      return
    }
    const a = CompareView.pick(runs, this.state.compareA, 0)
    const b = CompareView.pick(runs, this.state.compareB, 1)
    const measure = this.state.compareMeasure
    const choice = (name: string, value: string, patch: 'compareA' | 'compareB'): HTMLSelectElement => {
      const el = CompareView.select(name, runs.map((r): [string, string] => [r.id, r.label]), value)
      el.addEventListener('change', () => this.update(into, { [patch]: el.value }))
      return el
    }
    const measureEl = CompareView.select('measure', MEASURES, measure)
    measureEl.addEventListener('change', () => this.update(into, { compareMeasure: measureEl.value as CompareMeasure }))
    const muted = (text: string): HTMLElement => Dom.el('span', { class: 'compare-muted' }, text)
    root.appendChild(Dom.el('div', { class: 'compare-select' },
      muted('Run A'), choice('run-a', a, 'compareA'),
      muted('Run B'), choice('run-b', b, 'compareB'),
      Dom.el('span', { class: 'compare-measure' }, muted('Measure'), measureEl)))

    const input: FlagInputBase = { mapper: ActivityMapper.shared(this.data.config.mapping), config: this.data.config }
    const sa = this.side(a, input)
    const sb = this.side(b, input)
    root.appendChild(CompareView.stats(sa, sb))
    root.appendChild(CompareView.table(sa, sb, measure, StageInferrer.order(this.data.config)))
    root.appendChild(Dom.el('p', { class: 'compare-legend' },
      Dom.el('span', { class: 'compare-dot a' }), 'Run A ',
      Dom.el('span', { class: 'compare-dot b' }), 'Run B. ', LEGEND))
  }

  /** the choosable runs in start order; labels "<case>, <D Mon>" in UTC, later duplicates get " (run n)" */
  static runs(events: ProcessEvent[]): RunChoice[] {
    const first = new Map<string, ProcessEvent>()
    for (const e of events) {
      if (e.run_id === '') continue
      const have = first.get(e.run_id)
      if (have === undefined || e.ts < have.ts) first.set(e.run_id, e)
    }
    const counts = new Map<string, number>()
    return [...first.values()].sort((x, y) => x.ts - y.ts).map((e): RunChoice => {
      const day = new Date(e.ts)
      const base = `${e.case}, ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`
      const n = (counts.get(base) ?? 0) + 1
      counts.set(base, n)
      return { id: e.run_id, label: n === 1 ? base : `${base} (run ${n})`, start: e.ts }
    })
  }

  private static pick(runs: RunChoice[], id: string | null, fallback: number): string {
    return runs.some((r) => r.id === id) ? (id as string) : runs[fallback].id
  }

  private static select(name: string, options: [string, string][], value: string): HTMLSelectElement {
    const el = Dom.el('select', { 'data-control': name }) as HTMLSelectElement
    for (const [v, text] of options) el.appendChild(Dom.el('option', { value: v }, text))
    el.value = value
    return el
  }

  /** a state change re-renders this view; the shell only redraws the graph tab */
  private update(into: HTMLElement, patch: StatePatch): void {
    this.state.set(patch)
    this.render(into)
  }

  private side(id: string, input: FlagInputBase): Side {
    return { summary: RunComparison.summarize(this.data.events, id, input), extras: RunComparison.extras(this.data.events, id, input) }
  }

  private static stats(a: Side, b: Side): HTMLElement {
    const stat = (value: string, change: Change, label: string): HTMLElement => Dom.el('div', { class: 'compare-stat' },
      Dom.el('div', {}, Dom.el('span', { class: 'compare-num' }, value), Dom.el('span', { class: `compare-delta ${change.tone}` }, change.text)),
      Dom.el('div', { class: 'compare-label' }, label))
    return Dom.el('div', { class: 'compare-stats' },
      stat(Format.duration(b.summary.total.ms), CompareView.percentChange(a.summary.total.ms, b.summary.total.ms), 'active time'),
      stat(Format.count(b.extras.output), CompareView.percentChange(a.extras.output, b.extras.output), 'output tokens'),
      stat(String(b.summary.total.loops), CompareView.countChange(a.summary.total.loops, b.summary.total.loops, 'bad'), 'loops'),
      stat(String(b.extras.agentRuns), CompareView.countChange(a.extras.agentRuns, b.extras.agentRuns, 'warn'), 'agent runs'),
      stat(String(b.extras.rework), CompareView.countChange(a.extras.rework, b.extras.rework, 'bad'), 'rework rounds'))
  }

  /** whole percent from a to b; within 5% is "no change"; "–" when a is zero */
  private static percentChange(a: number, b: number): Change {
    const p = RunComparison.percent(a, b)
    if (p === null) return { text: DASH, tone: 'same' }
    if (Math.abs(p) <= NO_CHANGE) return { text: 'no change', tone: 'same' }
    return { text: `${p > 0 ? '+' : ''}${p}%`, tone: p < 0 ? 'good' : 'bad' }
  }

  /** absolute difference; lower is green, higher takes `higher` */
  private static countChange(a: number, b: number, higher: Tone): Change {
    const d = b - a
    if (d === 0) return { text: 'no change', tone: 'same' }
    return { text: `${d > 0 ? '+' : ''}${d}`, tone: d < 0 ? 'good' : higher }
  }

  private static table(a: Side, b: Side, measure: CompareMeasure, order: string[]): HTMLElement {
    const names = [...new Set([...a.summary.stages, ...b.summary.stages].map((s) => s.stage))]
    const rank = (stage: string): number => {
      const k = order.indexOf(stage)
      return k < 0 ? order.length : k
    }
    names.sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : x > y ? 1 : 0))
    const cell = (s: Side, stage: string): Cell | null => {
      const row = s.summary.stages.find((x) => x.stage === stage)
      return row === undefined ? null : { ms: row.ms, output: s.extras.stages.get(stage) ?? 0, loops: row.loops }
    }
    const rows = names.map((stage) => ({ stage, ca: cell(a, stage), cb: cell(b, stage) }))
    const value = (c: Cell): number => (measure === 'time' ? c.ms : measure === 'output' ? c.output : c.loops)
    const max = Math.max(0, ...rows.flatMap((r) => [r.ca, r.cb]).filter((c): c is Cell => c !== null).map(value))
    const width = (c: Cell): number => {
      const v = value(c)
      return v === 0 || max === 0 ? 0 : Math.max(BAR_MIN, Math.round((v / max) * BAR_MAX))
    }
    const td = (text: string, tone: Tone = ''): HTMLElement => Dom.el('td', tone === '' ? {} : { class: tone }, text)
    const measureLabel = MEASURES.find(([m]) => m === measure)?.[1] ?? ''
    const head = ['Stage', 'Time A', 'Time B', 'Change', 'Output A', 'Output B', 'Change', 'Loops A', 'Loops B', `${measureLabel} by stage, A over B`]
    const body = rows.map(({ stage, ca, cb }) => {
      const both = ca !== null && cb !== null
      const time = both ? CompareView.percentChange(ca.ms, cb.ms) : { text: '', tone: '' as Tone }
      const out = both ? CompareView.percentChange(ca.output, cb.output) : { text: '', tone: '' as Tone }
      const loopTone: Tone = both ? (cb.loops < ca.loops ? 'good' : cb.loops > ca.loops ? 'bad' : '') : ''
      const bars = Dom.el('div', { class: 'compare-bars' })
      if (ca !== null) bars.appendChild(Dom.el('div', { class: 'bar a', style: `width: ${width(ca)}px` }))
      if (cb !== null) bars.appendChild(Dom.el('div', { class: 'bar b', style: `width: ${width(cb)}px` }))
      return Dom.el('tr', {},
        td(stage),
        td(ca ? Format.duration(ca.ms) : DASH),
        td(cb ? Format.duration(cb.ms) : DASH),
        td(time.text, time.tone),
        td(ca ? Format.count(ca.output) : DASH),
        td(cb ? Format.count(cb.output) : DASH),
        td(out.text, out.tone),
        td(ca ? String(ca.loops) : DASH),
        td(cb ? String(cb.loops) : DASH, loopTone),
        Dom.el('td', {}, bars))
    })
    return Dom.el('table', { class: 'compare-table' },
      Dom.el('thead', {}, Dom.el('tr', {}, ...head.map((h) => Dom.el('th', {}, h)))),
      Dom.el('tbody', {}, ...body))
  }
}
