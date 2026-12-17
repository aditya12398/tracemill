import { StageInferrer } from '../../../hooks/process/stages/stage-inferrer'
import { Dom } from './dom'
import { Format } from './format'
import { SavedGroups } from './saved-groups'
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
const LEGEND = 'Each pair is A over B. A shorter bar is better. Green is lower than run A, red is higher. Stages that exist in only one run show a dash.'

type Tone = 'good' | 'bad' | 'warn' | 'same' | ''
/** something Run A or B can be: a run, or sessions taken together */
interface Choice { id: string; label: string; sessions?: Set<string>; heading?: string }
type Option = [value: string, text: string, heading?: string]
interface Change { text: string; tone: Tone }
interface Side { summary: RunSummary; extras: RunExtras }
interface Cell { ms: number; output: number; loops: number }

export class CompareView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const runs = this.choices()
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
      const el = CompareView.select(name, runs.map((r): Option => [r.id, r.label, r.heading]), value)
      el.addEventListener('change', () => this.update(into, { [patch]: el.value }))
      return el
    }
    const measureEl = CompareView.select('measure', MEASURES, measure)
    measureEl.addEventListener('change', () => this.update(into, { compareMeasure: measureEl.value as CompareMeasure }))
    const muted = (text: string): HTMLElement => Dom.el('span', { class: 'compare-muted' }, text)
    const key = (side: 'a' | 'b'): HTMLElement => Dom.el('span', { class: `compare-key ${side}` }, side.toUpperCase())
    root.appendChild(Dom.el('div', { class: 'compare-select' },
      key('a'), choice('run-a', a, 'compareA'),
      key('b'), choice('run-b', b, 'compareB')))

    const input: FlagInputBase = { mapper: ActivityMapper.shared(this.data.config.mapping), config: this.data.config }
    const of = (id: string): Choice => runs.find((r) => r.id === id) as Choice
    const sa = this.side(of(a), input)
    const sb = this.side(of(b), input)
    root.appendChild(Dom.el('div', {},
      Dom.el('p', { class: 'headline compare-verdict' }, CompareView.verdict(sa, sb)),
      Dom.el('p', { class: 'compare-legend' },
        Dom.el('span', { class: 'compare-dot a' }), 'Run A ',
        Dom.el('span', { class: 'compare-dot b' }), 'Run B. ', LEGEND)))
    root.appendChild(CompareView.stats(sa, sb))
    const order = StageInferrer.order(this.data.config)
    root.appendChild(Dom.el('div', { class: 'mirror-head' }, Dom.el('h2', {}, 'Where the difference is'), Dom.el('span', { class: 'compare-measure' }, muted('Measure'), measureEl)))
    root.appendChild(CompareView.mirror(sa, sb, measure, order))
    root.appendChild(Dom.el('details', { class: 'compare-exact' },
      Dom.el('summary', { class: 'link' }, 'Exact figures: time, output and loops for A and B by stage'),
      CompareView.table(sa, sb, measure, order)))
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

  private static pick(runs: Choice[], id: string | null, fallback: number): string {
    return runs.some((r) => r.id === id) ? (id as string) : runs[fallback].id
  }

  private static select(name: string, options: Option[], value: string): HTMLSelectElement {
    const el = Dom.el('select', { 'data-control': name }) as HTMLSelectElement
    const groups = new Map<string, HTMLElement>()
    for (const [v, text, heading] of options) {
      let into: HTMLElement = el
      if (heading) {
        const have = groups.get(heading)
        into = have ?? Dom.el('optgroup', { label: heading })
        if (!have) el.appendChild(groups.set(heading, into).get(heading) as HTMLElement)
      }
      into.appendChild(Dom.el('option', { value: v }, text))
    }
    el.value = value
    return el
  }

  /** a state change re-renders this view; the shell only redraws the graph tab */
  private update(into: HTMLElement, patch: StatePatch): void {
    this.state.set(patch)
    this.render(into)
  }

  private side({ id, sessions }: Choice, input: FlagInputBase): Side {
    // sessions taken together are summed as one run of their own
    const events = sessions ? this.data.events.filter((e) => sessions.has(e.session_id)).map((e) => ({ ...e, run_id: id })) : this.data.events
    return { summary: RunComparison.summarize(events, id, input), extras: RunComparison.extras(events, id, input) }
  }

  /** saved groups, then branches, then runs */
  private choices(): Choice[] {
    const present = new Set(this.data.events.map((e) => e.session_id))
    const group = (kind: string, name: string, ids: string[]): Choice[] => {
      const sessions = new Set(ids.filter((id) => present.has(id)))
      const label = `${name} (${sessions.size === 1 ? '1 session' : `${sessions.size} sessions`})`
      const heading = kind === 'group' ? 'Saved groups' : 'Branches'
      return sessions.size ? [{ id: `${kind}:${name}`, label, sessions, heading }] : []
    }
    const branches = new Map<string, string[]>()
    for (const [id, branch] of Object.entries(this.data.sessionBranches ?? {})) branches.set(branch, [...(branches.get(branch) ?? []), id])
    const picked = [
      ...Object.entries(new SavedGroups(this.data.caseName ?? '').all()).flatMap(([name, ids]) => group('group', name, ids)),
      ...[...branches].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([name, ids]) => group('branch', name, ids)),
    ]
    // runs need a heading only beside something else
    const runs = CompareView.runs(this.data.events)
    return [...picked, ...(picked.length ? runs.map((r): Choice => ({ ...r, heading: 'Runs' })) : runs)]
  }

  /** one sentence on B against A; a figure A never had is left out */
  private static verdict(a: Side, b: Side): string {
    const share = (from: number, to: number, less: string, more: string, same: string): string => {
      const p = RunComparison.percent(from, to)
      if (p === null) return ''
      return Math.abs(p) <= NO_CHANGE ? same : `${Math.abs(p)}% ${p < 0 ? less : more}`
    }
    const time = share(a.summary.total.ms, b.summary.total.ms, 'less active time than A', 'more active time than A', 'about the same active time as A')
    const output = share(a.extras.output, b.extras.output, 'fewer tokens', 'more tokens', 'about as many tokens')
    const d = b.summary.total.loops - a.summary.total.loops
    const times = Math.abs(d) === 1 ? 'once' : `${Math.abs(d)} times`
    const parts = [time && `took ${time}`, output && `wrote ${output}`, d !== 0 && `looped ${times} ${d < 0 ? 'less' : 'more'}`].filter((x): x is string => Boolean(x))
    if (parts.length === 0) return 'A and B cannot be compared: run A has no time or tokens recorded.'
    const last = parts.pop()!
    return `B ${parts.length ? `${parts.join(', ')} and ${last}` : last}.`
  }

  private static stats(a: Side, b: Side): HTMLElement {
    const stat = (label: string, va: number, vb: number, say: (n: number) => string, change: Change, words: [less: string, more: string]): HTMLElement => {
      const max = Math.max(va, vb)
      const row = (side: 'a' | 'b', v: number, shown: Record<string, string>): HTMLElement => Dom.el('div', { class: 'compare-pair' },
        Dom.el('span', { class: 'compare-side' }, side.toUpperCase()),
        Dom.el('span', { class: 'compare-track' }, Dom.el('span', { class: `bar ${side}`, style: `width: ${max === 0 ? 0 : (v / max) * 100}%` })),
        Dom.el('span', shown, say(v)))
      const difference = va === vb ? 'the same' : `B ${say(Math.abs(vb - va))} ${vb < va ? words[0] : words[1]}`
      return Dom.el('div', { class: 'compare-stat' },
        Dom.el('div', { class: 'compare-label' }, label),
        row('a', va, { class: 'compare-was' }),
        row('b', vb, { class: 'compare-num' }),
        Dom.el('div', {}, Dom.el('span', { class: `compare-words ${change.tone}` }, difference), Dom.el('span', { class: `compare-delta ${change.tone}` }, change.text)))
    }
    const fewer: [string, string] = ['fewer', 'more']
    const less: [string, string] = ['less', 'more']
    const count = (x: number, y: number, higher: Tone): Change => CompareView.countChange(x, y, higher)
    return Dom.el('div', { class: 'compare-stats' },
      stat('active time', a.summary.total.ms, b.summary.total.ms, Format.duration, CompareView.percentChange(a.summary.total.ms, b.summary.total.ms), less),
      stat('output tokens', a.extras.output, b.extras.output, Format.count, CompareView.percentChange(a.extras.output, b.extras.output), less),
      stat('loops', a.summary.total.loops, b.summary.total.loops, String, count(a.summary.total.loops, b.summary.total.loops, 'bad'), fewer),
      stat('agent runs', a.extras.agentRuns, b.extras.agentRuns, String, count(a.extras.agentRuns, b.extras.agentRuns, 'warn'), fewer),
      stat('rework rounds', a.extras.rework, b.extras.rework, String, count(a.extras.rework, b.extras.rework, 'bad'), fewer))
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

  /** every stage either side went through, in stage order, with what each side did in it */
  private static rows(a: Side, b: Side, order: string[]): { stage: string; ca: Cell | null; cb: Cell | null }[] {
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
    return names.map((stage) => ({ stage, ca: cell(a, stage), cb: cell(b, stage) }))
  }

  private static value(c: Cell, measure: CompareMeasure): number {
    return measure === 'time' ? c.ms : measure === 'output' ? c.output : c.loops
  }

  /** the stages facing each other: A grows to the left, B to the right */
  private static mirror(a: Side, b: Side, measure: CompareMeasure, order: string[]): HTMLElement {
    const rows = CompareView.rows(a, b, order)
    const max = Math.max(0, ...rows.flatMap((r) => [r.ca, r.cb]).map((c) => (c ? CompareView.value(c, measure) : 0)))
    const say = measure === 'time' ? Format.duration : measure === 'output' ? Format.count : String
    const side = (name: 'a' | 'b', c: Cell | null): HTMLElement => {
      if (c === null) return Dom.el('span', { class: `mirror-${name}` }, Dom.el('span', { class: 'compare-muted' }, 'not done'))
      const v = CompareView.value(c, measure)
      const bar = Dom.el('span', { class: `bar ${name}`, style: `width: ${max === 0 ? 0 : (v / max) * 80}%` })
      const text = Dom.el('span', { class: 'mirror-value' }, say(v))
      return Dom.el('span', { class: `mirror-${name}` }, ...(name === 'a' ? [text, bar] : [bar, text]))
    }
    const difference = (ca: Cell | null, cb: Cell | null): Change => {
      if (ca === null || cb === null) return { text: `only in ${ca ? 'A' : 'B'}`, tone: 'same' }
      const [from, to] = [CompareView.value(ca, measure), CompareView.value(cb, measure)]
      if (from === to) return { text: 'the same', tone: 'same' }
      const word = to < from ? (measure === 'loops' ? 'fewer' : 'less') : 'more'
      const p = RunComparison.percent(from, to)
      const percent = p === null || measure === 'loops' ? '' : ` (${p > 0 ? '+' : ''}${p}%)`
      return { text: `${say(Math.abs(to - from))} ${word}${percent}`, tone: to < from ? 'good' : 'bad' }
    }
    return Dom.el('div', { class: 'mirror' },
      Dom.el('div', { class: 'mirror-titles' }, Dom.el('span', { class: 'mirror-a' }, '◂ A'), Dom.el('span', {}, 'Stage'), Dom.el('span', { class: 'mirror-b' }, 'B ▸'), Dom.el('span', {}, 'B against A')),
      ...rows.map(({ stage, ca, cb }) => {
        const d = difference(ca, cb)
        return Dom.el('div', { class: 'mirror-row' }, side('a', ca), Dom.el('span', { class: 'mirror-stage' }, stage), side('b', cb), Dom.el('span', { class: `mirror-diff ${d.tone}` }, d.text))
      }))
  }

  private static table(a: Side, b: Side, measure: CompareMeasure, order: string[]): HTMLElement {
    const rows = CompareView.rows(a, b, order)
    const value = (c: Cell): number => CompareView.value(c, measure)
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
