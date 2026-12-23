import { ActivityMapper } from '../../../hooks/process/activity-map'
import { ActiveTime } from '../../../hooks/process/analysis/active-time'
import { RunComparison, type FlagInputBase } from '../../../hooks/process/analysis/comparison'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Format } from '../../viewer/client/format'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { FinishedTasks } from './finished-tasks'
import { PAGE_WORDS } from './words/page-words'
import { RUNS_V093_WORDS } from './words/runs-v093-words'

/** One side of a before-and-after comparison, per task. */

export interface SideFigures {
  tasks: number
  /** finished task count; null when no task could be counted */
  finished: number | null
  activeMsPerTask: number
  outputPerTask: number
  loopsPerTask: number
  reworkPerTask: number
  stepsPerTask: number
  /** the tasks that logged anything for each of the three averages above that can go unlogged; each divides by these only */
  measured: Measured
}

export interface Measured {
  time: number
  output: number
  steps: number
}

export interface MeasureRow {
  id: string
  label: string
  sub: string
  a: number
  b: number
  aText: string
  bText: string
  max: number
  verdict: 'better' | 'worse' | 'same'
  verdictText: string
  /** lowest to highest request on each side, each value that request's total per task in it, when known */
  aRange?: string
  bRange?: string
}

interface Judgement {
  verdict: 'better' | 'worse' | 'same'
  /** relative change from a to b; null when a is zero and b is not */
  rel: number | null
}

type RowId = keyof typeof RUNS_V093_WORDS.rows

/** one request's events, linked to the next request of the same group */
interface RequestChain {
  list: ProcessEvent[]
  next: RequestChain | null
}

/** requests joined by a shared task; `into` points at the group that took it in, null while it stands on its own */
interface RequestGroup {
  stamp: number
  head: RequestChain
  tail: RequestChain
  into: RequestGroup | null
}

const SIDE_RUN = 'side'
const SCALE_HEADROOM = 1.25

/** Per-task figures for one side, and the verdict for each measure. */
export class BeforeAfterModel {
  static readonly MIN_TASKS = 5
  static readonly SAME_WITHIN = 0.1

  static figures(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): SideFigures {
    const tasks = BeforeAfterModel.taskCount(events)
    if (tasks === 0) {
      return { tasks: 0, finished: null, activeMsPerTask: 0, outputPerTask: 0, loopsPerTask: 0, reworkPerTask: 0, stepsPerTask: 0, measured: { time: 0, output: 0, steps: 0 } }
    }
    const run = events.map((e) => ({ ...e, run_id: SIDE_RUN }))
    const input: FlagInputBase = { mapper: ActivityMapper.shared(config.mapping), config }
    const summary = RunComparison.summarize(run, SIDE_RUN, input)
    const extras = RunComparison.extras(run, SIDE_RUN, input)
    const finished = FinishedTasks.count(events, config)
    const calls = events.filter((e) => e.event_type === 'tool_call').length
    const measured = BeforeAfterModel.measured(events, config)
    // 0 where no task logged it, which the rows read as not measured
    const over = (total: number, units: number): number => (units > 0 ? total / units : 0)
    return {
      tasks,
      finished,
      measured,
      activeMsPerTask: over(summary.total.ms, measured.time),
      outputPerTask: over(extras.output, measured.output),
      loopsPerTask: summary.total.loops / tasks,
      reworkPerTask: extras.rework / tasks,
      stepsPerTask: over(calls, measured.steps),
    }
  }

  /**
   * Active time per task (per session where no task ids were logged), adding up to the side's total.
   * The recorder can split one request into several tasks, so the time between two tasks is shared equally by both.
   */
  static taskTimes(events: ProcessEvent[], config: ProcessConfig): Map<string, number> {
    const byTask = events.some((e) => e.task_id !== '')
    const clock = new ActiveTime(config.thresholds.idleMs)
    const before = new Map<string, string | null>()
    const out = new Map<string, number>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      const key = !byTask ? e.session_id : e.task_id === '' ? null : TaskTags.key(e)
      const worked = clock.worked(e, clock.gap(e))
      const sides = [before.get(e.session_id), key].filter((k): k is string => !!k)
      if (worked > 0) for (const k of sides) out.set(k, (out.get(k) ?? 0) + worked / sides.length)
      before.set(e.session_id, key)
    }
    return out
  }

  /** how many tasks (or sessions) logged any active time, output tokens or tool calls */
  private static measured(events: ProcessEvent[], config: ProcessConfig): Measured {
    const byTask = events.some((e) => e.task_id !== '')
    const output = new Set<string>()
    const steps = new Set<string>()
    for (const e of events) {
      if (byTask && e.task_id === '') continue
      const key = byTask ? TaskTags.key(e) : e.session_id
      if (e.tokens.output > 0) output.add(key)
      if (e.event_type === 'tool_call') steps.add(key)
    }
    return { time: BeforeAfterModel.taskTimes(events, config).size, output: output.size, steps: steps.size }
  }

  static rows(a: SideFigures, b: SideFigures): MeasureRow[] {
    const out = [
      BeforeAfterModel.lowerRow('time', a.activeMsPerTask, b.activeMsPerTask, Format.duration),
      BeforeAfterModel.lowerRow('output', a.outputPerTask, b.outputPerTask, (n) => Format.count(Math.round(n))),
      BeforeAfterModel.lowerRow('loops', a.loopsPerTask, b.loopsPerTask, BeforeAfterModel.decimal),
      BeforeAfterModel.lowerRow('rework', a.reworkPerTask, b.reworkPerTask, BeforeAfterModel.decimal),
      BeforeAfterModel.lowerRow('steps', a.stepsPerTask, b.stepsPerTask, BeforeAfterModel.decimal),
    ]
    if (a.finished !== null && b.finished !== null && a.tasks > 0 && b.tasks > 0) {
      out.push(BeforeAfterModel.finishRow(a.finished / a.tasks, b.finished / b.tasks))
    }
    return out
  }

  /** per measure, the lowest and highest per-task value of one request on this side: the spread behind a mean over few tasks */
  static ranges(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): Partial<Record<RowId, { low: number; high: number }>> {
    const out: Partial<Record<RowId, { low: number; high: number }>> = {}
    const put = (id: RowId, v: number): void => {
      const cur = out[id]
      out[id] = cur === undefined ? { low: v, high: v } : { low: Math.min(cur.low, v), high: Math.max(cur.high, v) }
    }
    for (const list of BeforeAfterModel.requestGroups(events)) {
      const f = BeforeAfterModel.figures(list, config)
      if (f.measured.time > 0) put('time', f.activeMsPerTask)
      if (f.measured.output > 0) put('output', f.outputPerTask)
      put('loops', f.loopsPerTask)
      put('rework', f.reworkPerTask)
      if (f.measured.steps > 0) put('steps', f.stepsPerTask)
    }
    return out
  }

  static withRanges(rows: MeasureRow[], a: ReturnType<typeof BeforeAfterModel.ranges>, b: ReturnType<typeof BeforeAfterModel.ranges>): MeasureRow[] {
    const fmt = (id: string, n: number): string => id === 'time' ? Format.duration(n) : id === 'output' ? Format.count(Math.round(n)) : BeforeAfterModel.decimal(n)
    const text = (id: string, r: { low: number; high: number } | undefined): string | undefined =>
      r === undefined ? undefined : RUNS_V093_WORDS.range(fmt(id, r.low), fmt(id, r.high))
    return rows.map((row) => row.id === 'finish' ? row : { ...row, aRange: text(row.id, a[row.id as RowId]), bRange: text(row.id, b[row.id as RowId]) })
  }

  /**
   * The row with the largest relative change, the same figure the chart prints ("638% more").
   * A rise from zero has no relative size, so it leads only when no row with a base changed; null when nothing changed.
   */
  static biggest(rows: MeasureRow[]): MeasureRow | null {
    const rel = (r: MeasureRow): number | null => (r.a === 0 ? null : Math.abs((r.b - r.a) / r.a))
    const based = rows.filter((r) => r.a !== r.b && rel(r) !== null).sort((x, y) => rel(y)! - rel(x)!)
    if (based.length > 0) return based[0]!
    return rows.find((r) => r.a !== r.b) ?? null
  }

  static enough(a: SideFigures, b: SideFigures): boolean {
    return a.tasks >= BeforeAfterModel.MIN_TASKS && b.tasks >= BeforeAfterModel.MIN_TASKS
  }

  /**
   * The events of each request, so that each value is the time, output and so on per task in one request.
   * Every task and every event lands in exactly one group, which keeps the mean over all tasks inside the range:
   * requests that share a task (a subagent still running) are joined, and one with no task joins the first.
   */
  private static requestGroups(events: ProcessEvent[]): ProcessEvent[][] {
    // linear: a task key points at its group (union-find), and a join links the request chains instead of copying events.
    // A joined group goes last, its parts in the order they were last joined, then the new request: the order before this was linear.
    const owner = new Map<string, RequestGroup>()
    const root = (g: RequestGroup): RequestGroup => {
      let r = g
      while (r.into !== null) r = r.into
      for (let n = g; n !== r; ) {
        const up: RequestGroup = n.into!
        n.into = r
        n = up
      }
      return r
    }
    const live: RequestGroup[] = []
    const loose: ProcessEvent[] = []
    for (const list of ActiveTime.requests(events)) {
      const keys = new Set(list.filter((e) => e.task_id !== '').map((e) => TaskTags.key(e)))
      if (keys.size === 0) {
        loose.push(...list)
        continue
      }
      const shared = [...new Set([...keys].flatMap((k) => { const g = owner.get(k); return g === undefined ? [] : [root(g)] }))].sort((x, y) => x.stamp - y.stamp)
      const link: RequestChain = { list, next: null }
      const group: RequestGroup = { stamp: live.length, head: link, tail: link, into: null }
      for (const g of shared.reverse()) {
        g.tail.next = group.head
        group.head = g.head
        g.into = group
      }
      for (const k of keys) if (!owner.has(k)) owner.set(k, group)
      live.push(group)
    }
    const out: ProcessEvent[][] = []
    for (const g of live) {
      if (g.into !== null) continue
      const all: ProcessEvent[] = []
      for (let c: RequestChain | null = g.head; c !== null; c = c.next) for (const e of c.list) all.push(e)
      out.push(all)
    }
    for (const e of loose) out[0]?.push(e)
    return out
  }

  private static taskCount(events: ProcessEvent[]): number {
    // same key as FinishedTasks and the Cost page (session/task), so the finish rate can never pass 100%
    const tasks = new Set(events.filter((e) => e.task_id !== '').map((e) => TaskTags.key(e)))
    if (tasks.size > 0) return tasks.size
    return new Set(events.map((e) => e.session_id)).size
  }

  private static lowerRow(id: RowId, a: number, b: number, fmt: (n: number) => string): MeasureRow {
    // time, tokens and steps are 0 only when nothing was logged; repeats and redone work can be a true 0
    const unlogged = id === 'time' || id === 'output' || id === 'steps'
    if (unlogged && (a === 0 || b === 0)) {
      const text = (n: number): string => (n === 0 ? PAGE_WORDS.notMeasured : fmt(n))
      return BeforeAfterModel.row(id, a, b, text(a), text(b), 'same', PAGE_WORDS.notMeasured)
    }
    const j = BeforeAfterModel.judge(a, b, false)
    const pct = j.rel === null ? 0 : Math.round(Math.abs(j.rel) * 100)
    const v = RUNS_V093_WORDS.verdict
    let verdictText: string
    if (j.rel === null) verdictText = v.fromZero
    else if (j.verdict === 'same') verdictText = v.signed(pct, j.rel > 0)
    else if (id === 'time') verdictText = j.verdict === 'better' ? v.faster(pct) : v.slower(pct)
    else verdictText = j.verdict === 'better' ? v.fewer(pct) : v.more(pct)
    return BeforeAfterModel.row(id, a, b, fmt(a), fmt(b), j.verdict, verdictText)
  }

  private static finishRow(a: number, b: number): MeasureRow {
    const j = BeforeAfterModel.judge(a, b, true)
    const points = Math.round((b - a) * 100)
    const pct = (n: number): string => `${Math.round(n * 100)}%`
    return BeforeAfterModel.row('finish', a, b, pct(a), pct(b), j.verdict, RUNS_V093_WORDS.verdict.points(points))
  }

  private static row(id: RowId, a: number, b: number, aText: string, bText: string, verdict: MeasureRow['verdict'], verdictText: string): MeasureRow {
    const words = RUNS_V093_WORDS.rows[id]
    return { id, label: words.label, sub: words.sub, a, b, aText, bText, max: Math.max(a, b) * SCALE_HEADROOM, verdict, verdictText }
  }

  private static judge(a: number, b: number, higherIsBetter: boolean): Judgement {
    if (a === b) return { verdict: 'same', rel: 0 }
    if (a === 0) return { verdict: (b > a) === higherIsBetter ? 'better' : 'worse', rel: null }
    const rel = (b - a) / a
    if (Math.abs(rel) < BeforeAfterModel.SAME_WITHIN) return { verdict: 'same', rel }
    return { verdict: (rel > 0) === higherIsBetter ? 'better' : 'worse', rel }
  }

  private static decimal(n: number): string {
    return n.toFixed(1)
  }
}
