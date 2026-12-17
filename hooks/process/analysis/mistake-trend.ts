import { PROBLEM_CLASSES } from './problem-classifier'
import type { TaskProfile } from './task-profiler'

export interface TrendRow {
  measure: 'corrections' | 'loops' | 'rework'
  earlier: number
  later: number
  earlierPerTask: number
  laterPerTask: number
  change: 'up' | 'down' | 'same'
}

/** null rows: one half has too few tasks to say */
export interface Trend {
  earlierTasks: number
  laterTasks: number
  rows: TrendRow[] | null
}

const MOVE = 3
const MEASURES: [TrendRow['measure'], (p: TaskProfile) => number][] = [
  ['corrections', (p) => p.corrections ?? 0],
  ['loops', (p) => p.loops],
  ['rework', (p) => p.rework],
]

/** Are the mistakes going down? The oldest half of the tasks against the newer half. */
export class MistakeTrend {
  static of(profiles: TaskProfile[], tooFew: number): Trend {
    const sorted = [...profiles].sort((a, b) => a.started - b.started || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    const cut = Math.floor(sorted.length / 2)
    const earlier = sorted.slice(0, cut)
    const later = sorted.slice(cut)
    const rows = earlier.length < tooFew || later.length < tooFew
      ? null
      // with no stages anywhere a return could not be seen: 0.00 would read as a clean result
      : MEASURES.filter(([measure]) => measure !== 'rework' || sorted.some((p) => p.stagesRecorded))
        .map(([measure, count]) => MistakeTrend.row(measure, count, earlier, later))
    return { earlierTasks: earlier.length, laterTasks: later.length, rows }
  }

  /** the classes whose two halves each have enough tasks, in the usual class order */
  static byClass(profiles: TaskProfile[], tooFew: number): { problem_class: string; trend: Trend }[] {
    return PROBLEM_CLASSES.flatMap((problem_class) => {
      const trend = MistakeTrend.of(profiles.filter((p) => p.problem_class === problem_class), tooFew)
      return trend.rows === null ? [] : [{ problem_class, trend }]
    })
  }

  /** for example "up, 1 to 4" or "no clear change, 0 to 1" */
  static words(row: TrendRow): string {
    const label = { up: 'up', down: 'down', same: 'no clear change' }[row.change]
    return `${label}, ${row.earlier} to ${row.later}`
  }

  private static row(measure: TrendRow['measure'], count: (p: TaskProfile) => number, earlier: TaskProfile[], later: TaskProfile[]): TrendRow {
    const before = earlier.reduce((sum, p) => sum + count(p), 0)
    const after = later.reduce((sum, p) => sum + count(p), 0)
    const diff = after - before
    return {
      measure,
      earlier: before,
      later: after,
      earlierPerTask: earlier.length === 0 ? 0 : before / earlier.length,
      laterPerTask: later.length === 0 ? 0 : after / later.length,
      change: diff >= MOVE ? 'up' : diff <= -MOVE ? 'down' : 'same',
    }
  }
}
