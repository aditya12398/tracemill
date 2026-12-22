import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison, type FlagInputBase } from '../../../hooks/process/analysis/comparison'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Format } from '../../viewer/client/format'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { FinishedTasks } from './finished-tasks'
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
}

interface Judgement {
  verdict: 'better' | 'worse' | 'same'
  /** relative change from a to b; null when a is zero and b is not */
  rel: number | null
}

type RowId = keyof typeof RUNS_V093_WORDS.rows

const SIDE_RUN = 'side'
const SCALE_HEADROOM = 1.25

/** Per-task figures for one side, and the verdict for each measure. */
export class BeforeAfterModel {
  static readonly MIN_TASKS = 5
  static readonly SAME_WITHIN = 0.1

  static figures(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): SideFigures {
    const tasks = BeforeAfterModel.taskCount(events)
    if (tasks === 0) {
      return { tasks: 0, finished: null, activeMsPerTask: 0, outputPerTask: 0, loopsPerTask: 0, reworkPerTask: 0, stepsPerTask: 0 }
    }
    const run = events.map((e) => ({ ...e, run_id: SIDE_RUN }))
    const input: FlagInputBase = { mapper: ActivityMapper.shared(config.mapping), config }
    const summary = RunComparison.summarize(run, SIDE_RUN, input)
    const extras = RunComparison.extras(run, SIDE_RUN, input)
    const finished = FinishedTasks.count(events, config)
    const calls = events.filter((e) => e.event_type === 'tool_call').length
    return {
      tasks,
      finished,
      activeMsPerTask: summary.total.ms / tasks,
      outputPerTask: extras.output / tasks,
      loopsPerTask: summary.total.loops / tasks,
      reworkPerTask: extras.rework / tasks,
      stepsPerTask: calls / tasks,
    }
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

  static enough(a: SideFigures, b: SideFigures): boolean {
    return a.tasks >= BeforeAfterModel.MIN_TASKS && b.tasks >= BeforeAfterModel.MIN_TASKS
  }

  private static taskCount(events: ProcessEvent[]): number {
    // same key as FinishedTasks and the Cost page (session/task), so the finish rate can never pass 100%
    const tasks = new Set(events.filter((e) => e.task_id !== '').map((e) => TaskTags.key(e)))
    if (tasks.size > 0) return tasks.size
    return new Set(events.map((e) => e.session_id)).size
  }

  private static lowerRow(id: RowId, a: number, b: number, fmt: (n: number) => string): MeasureRow {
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
