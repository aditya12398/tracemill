import { Mulberry32 } from '../hotspots/mulberry32'
import type { Range } from './harness-data'

/** bootstrap over tasks, not runs: each task is one unit, so a task with many runs does not weigh more */
export class TaskBootstrap {
  static range(values: { taskId: string; value: number; runs: number }[], seed: number, rounds = 2000): Range | null {
    if (values.length === 0) return null
    // sorted first, so the input order cannot change the result
    const sorted = [...values].sort((a, b) => {
      if (a.taskId !== b.taskId) return a.taskId < b.taskId ? -1 : 1
      return a.value - b.value
    })
    const n = sorted.length
    const mean = sorted.reduce((sum, v) => sum + v.value, 0) / n
    const runs = sorted.reduce((sum, v) => sum + v.runs, 0)
    const rng = new Mulberry32(seed)
    const means: number[] = []
    for (let r = 0; r < rounds; r++) {
      let total = 0
      for (let i = 0; i < n; i++) total += sorted[Math.floor(rng.next() * n)].value
      means.push(total / n)
    }
    means.sort((a, b) => a - b)
    return {
      mean,
      lo: means[Math.floor(0.025 * rounds)],
      hi: means[Math.min(rounds - 1, Math.floor(0.975 * rounds))],
      tasks: n,
      runs,
    }
  }
}
