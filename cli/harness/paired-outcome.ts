import type { RunRecord } from './run-record'

/** per shared task, the majority result of each side's counted runs (a tie within a side is not passed); a win is other passes and base does not */
export class PairedOutcome {
  static of(base: RunRecord[], other: RunRecord[]): { wins: number; losses: number; same: number } {
    const baseVerdicts = PairedOutcome.verdicts(base)
    const otherVerdicts = PairedOutcome.verdicts(other)
    let wins = 0
    let losses = 0
    let same = 0
    for (const [taskId, basePassed] of baseVerdicts) {
      const otherPassed = otherVerdicts.get(taskId)
      if (otherPassed === undefined) continue
      if (otherPassed && !basePassed) wins++
      else if (basePassed && !otherPassed) losses++
      else same++
    }
    return { wins, losses, same }
  }

  private static verdicts(runs: RunRecord[]): Map<string, boolean> {
    const counts = new Map<string, { passed: number; total: number }>()
    for (const r of runs) {
      if (r.passed === null) continue
      const c = counts.get(r.taskId) ?? { passed: 0, total: 0 }
      c.total++
      if (r.passed) c.passed++
      counts.set(r.taskId, c)
    }
    const verdicts = new Map<string, boolean>()
    for (const [taskId, c] of counts) verdicts.set(taskId, c.passed * 2 > c.total)
    return verdicts
  }
}
