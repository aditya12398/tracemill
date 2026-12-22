import type { Range } from './harness-data'
import type { RunRecord } from './run-record'
import { TaskBootstrap } from './task-bootstrap'

export interface HarnessMeasure {
  finished: Range | null            // per task: share of its counted runs that passed
  tokensPerFinished: number | null  // tokens of ALL counted runs / passed runs; null when none passed or any run has no token count
  repeatRate: number | null         // of all mistakes, the share whose signature was already seen in an EARLIER run (by `at`, then id) of this list; null when no mistakes
  consistency: number | null        // share of tasks that passed in every counted run, over tasks with 2+ counted runs; null when none
  codeShare: number | null          // codeSteps / (codeSteps + modelSteps); null when 0
  broken: number                    // runs with passed === null; they count nowhere else
}

/** the measures of a harness from its run records; broken runs (passed === null) count only in broken */
export class HarnessMeasurer {
  static measure(runs: RunRecord[], seed = 1): HarnessMeasure {
    const counted = runs.filter((r) => r.passed !== null)
    const byTask = HarnessMeasurer.byTask(counted)
    const perTask = [...byTask.entries()].map(([taskId, rs]) => ({
      taskId,
      value: HarnessMeasurer.share(rs),
      runs: rs.length,
    }))

    const passed = counted.filter((r) => r.passed === true).length
    const tokens = counted.reduce<number | null>((sum, r) => (sum === null || r.tokens === null ? null : sum + r.tokens), 0)

    const ordered = [...counted].sort((a, b) => a.at - b.at || HarnessMeasurer.order(a.id, b.id))
    const seenBefore = new Set<string>()
    let mistakes = 0
    let repeats = 0
    for (const r of ordered) {
      for (const m of r.mistakes) {
        mistakes++
        if (seenBefore.has(m)) repeats++
      }
      for (const m of r.mistakes) seenBefore.add(m)
    }

    const multi = [...byTask.values()].filter((rs) => rs.length >= 2)
    const steady = multi.filter((rs) => rs.every((r) => r.passed === true)).length

    const codeSteps = counted.reduce((sum, r) => sum + r.codeSteps, 0)
    const modelSteps = counted.reduce((sum, r) => sum + r.modelSteps, 0)

    return {
      finished: TaskBootstrap.range(perTask, seed),
      tokensPerFinished: passed === 0 || tokens === null ? null : tokens / passed,
      repeatRate: mistakes === 0 ? null : repeats / mistakes,
      consistency: multi.length === 0 ? null : steady / multi.length,
      codeShare: codeSteps + modelSteps === 0 ? null : codeSteps / (codeSteps + modelSteps),
      broken: runs.length - counted.length,
    }
  }

  /** difference other minus base per task on both sides, bootstrapped by task; one model only */
  static lift(base: RunRecord[], other: RunRecord[], seed = 1): Range | null {
    const models = new Set([...base, ...other].map((r) => r.model))
    if (models.size > 1) throw new Error('lift needs the same model on both sides')
    const baseByTask = HarnessMeasurer.byTask(base.filter((r) => r.passed !== null))
    const otherByTask = HarnessMeasurer.byTask(other.filter((r) => r.passed !== null))
    const values: { taskId: string; value: number; runs: number }[] = []
    for (const [taskId, baseRuns] of baseByTask) {
      const otherRuns = otherByTask.get(taskId)
      if (otherRuns === undefined) continue
      values.push({
        taskId,
        value: HarnessMeasurer.share(otherRuns) - HarnessMeasurer.share(baseRuns),
        runs: baseRuns.length + otherRuns.length,
      })
    }
    return TaskBootstrap.range(values, seed)
  }

  private static byTask(runs: RunRecord[]): Map<string, RunRecord[]> {
    const map = new Map<string, RunRecord[]>()
    for (const r of runs) map.set(r.taskId, [...(map.get(r.taskId) ?? []), r])
    return map
  }

  private static share(runs: RunRecord[]): number {
    return runs.filter((r) => r.passed === true).length / runs.length
  }

  private static order(a: string, b: string): number {
    if (a === b) return 0
    return a < b ? -1 : 1
  }
}
