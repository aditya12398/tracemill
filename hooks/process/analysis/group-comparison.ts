import { PROBLEM_CLASSES, type ProblemClass } from './problem-classifier'
import type { TaskProfile } from './task-profiler'

export type Dimension = 'harness' | 'model' | 'branch' | 'group' | 'run'

export interface CompareQuery {
  by: Dimension
  sides?: string[]                              // default: every value present
  only?: { dim: Dimension; value: string }      // narrows the tasks before anything else
  branches?: Record<string, string>             // session_id -> branch
  groups?: Record<string, string[]>             // group name -> session_ids; a task may be in several
}

export interface GroupRow {
  side: string
  harness: string; model: string
  problem_class: ProblemClass | 'all'
  tasks: number; finished_tasks: number
  finish_rate: number | null; loops_per_task: number | null; rework_per_task: number | null
  detours_per_task: number | null; steps_to_finish: number | null
  too_few: boolean
  loops_only: boolean
  fewest: boolean
  keys: string[]                                // the task keys behind the row
}

export interface Comparison { sides: string[]; choices: string[]; rows: GroupRow[] }

/** Groups task profiles by one dimension and works out the comparison figures for each side. */
export class GroupComparison {
  static of(profiles: TaskProfile[], query: CompareQuery, tooFew: number): Comparison {
    const { only } = query
    if (only) {
      const all = GroupComparison.choices(profiles, only.dim, query)
      if (!all.includes(only.value)) throw GroupComparison.unknown(only.dim, only.value, all)
    }
    const tasks = only ? profiles.filter((p) => GroupComparison.values(p, only.dim, query).includes(only.value)) : profiles
    const choices = GroupComparison.choices(tasks, query.by, query)
    const sides = query.sides ? GroupComparison.given(query.sides, query.by, choices) : choices

    const sideTasks = new Map(sides.map((side) => [side, tasks.filter((p) => GroupComparison.values(p, query.by, query).includes(side))]))
    const loopsOnly = new Map(sides.map((side) => [side, !sideTasks.get(side)!.some((p) => p.stagesRecorded)]))

    const rows: GroupRow[] = []
    for (const cls of ['all' as const, ...PROBLEM_CLASSES]) {
      for (const side of sides) {
        const mine = sideTasks.get(side)!.filter((p) => cls === 'all' || p.problem_class === cls)
        if (mine.length === 0) continue
        rows.push(GroupComparison.row(side, query.by, cls, mine, loopsOnly.get(side)!, tooFew))
      }
    }

    if (![...loopsOnly.values()].some((x) => x)) GroupComparison.markFewest(rows)
    return { sides, choices, rows }
  }

  /** values present, sorted; empty values are not values */
  static choices(profiles: TaskProfile[], dim: Dimension, query: Pick<CompareQuery, 'branches' | 'groups'>): string[] {
    return [...new Set(profiles.flatMap((p) => GroupComparison.values(p, dim, query)))].sort()
  }

  private static values(p: TaskProfile, dim: Dimension, query: Pick<CompareQuery, 'branches' | 'groups'>): string[] {
    switch (dim) {
      case 'harness': return GroupComparison.present([p.harness])
      case 'model': return GroupComparison.present([p.model])
      case 'run': return GroupComparison.present([p.run_id])
      case 'branch': return GroupComparison.present([query.branches?.[p.session_id]])
      case 'group': return GroupComparison.present(
        Object.entries(query.groups ?? {}).filter(([, ids]) => ids.includes(p.session_id)).map(([name]) => name))
    }
  }

  private static present(values: (string | undefined)[]): string[] {
    return values.filter((v): v is string => typeof v === 'string' && v !== '')
  }

  private static given(list: string[], by: Dimension, choices: string[]): string[] {
    for (const side of list) if (!choices.includes(side)) throw GroupComparison.unknown(by, side, choices)
    return [...new Set(list)]
  }

  private static unknown(dim: Dimension, value: string, choices: string[]): Error {
    return new Error(`unknown ${dim} "${value}"; choose from: ${choices.join(', ')}`)
  }

  private static row(side: string, by: Dimension, cls: ProblemClass | 'all', mine: TaskProfile[], loopsOnly: boolean, tooFew: number): GroupRow {
    const tasks = mine.length
    const finished = mine.filter((p) => p.finished)
    const steps = finished.map((p) => p.steps).filter((s): s is number => s !== null)
    const small = tasks < tooFew
    const per = (sum: number): number => sum / tasks
    const sum = (pick: (p: TaskProfile) => number): number => mine.reduce((acc, p) => acc + pick(p), 0)
    return {
      side,
      harness: by === 'harness' ? side : GroupComparison.shared(mine.map((p) => p.harness)),
      model: by === 'model' ? side : GroupComparison.shared(mine.map((p) => p.model)),
      problem_class: cls,
      tasks,
      finished_tasks: finished.length,
      finish_rate: small ? null : per(finished.length),
      loops_per_task: small ? null : per(sum((p) => p.loops)),
      rework_per_task: small || loopsOnly ? null : per(sum((p) => p.rework)),
      detours_per_task: small ? null : per(loopsOnly ? sum((p) => p.loops) : sum((p) => p.detours)),
      steps_to_finish: small ? null : GroupComparison.median(steps),
      too_few: small,
      loops_only: loopsOnly,
      fewest: false,
      keys: mine.map((p) => p.key),
    }
  }

  /** the one value the tasks share, 'mixed' when several, '' when none */
  private static shared(values: string[]): string {
    const distinct = [...new Set(values.filter((v) => v !== ''))]
    if (distinct.length === 0) return ''
    return distinct.length === 1 ? distinct[0]! : 'mixed'
  }

  private static median(xs: number[]): number | null {
    if (xs.length === 0) return null
    const sorted = [...xs].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
  }

  /** per class, the lowest detours per task among rows that are not too few; needs 2 or more such rows */
  private static markFewest(rows: GroupRow[]): void {
    const round = (x: number): number => Math.round(x * 100) / 100
    for (const cls of new Set(rows.map((r) => r.problem_class))) {
      const eligible = rows.filter((r) => r.problem_class === cls && !r.too_few)
      if (eligible.length < 2) continue
      const lowest = Math.min(...eligible.map((r) => round(r.detours_per_task!)))
      for (const r of eligible) if (round(r.detours_per_task!) === lowest) r.fewest = true
    }
  }
}
