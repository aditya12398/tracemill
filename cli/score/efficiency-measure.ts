import { BaseMeasure } from './base-measure'
import type { MeasureContext } from './measure-context'
import type { TaskFacts } from './task-facts'

const CAP = 4

/** the user's median tokens and time per task, divided by this task's; 1 is the median, capped at 4 */
export class EfficiencyMeasure extends BaseMeasure {
  readonly axis = 'efficiency' as const

  taskValue(task: TaskFacts, ctx: MeasureContext): number | null {
    const mt = ctx.medianTokensPerTask
    const mm = ctx.medianMsPerTask
    if (typeof mt !== 'number' || typeof mm !== 'number' || !(mt > 0) || !(mm > 0)) return null
    const tokens = BaseMeasure.count(task.tokens)
    const ms = BaseMeasure.count(task.durationMs)
    if (!(tokens > 0 || ms > 0)) return null
    return Math.min(CAP, (mt / Math.max(tokens, 1) + mm / Math.max(ms, 1)) / 2)
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return [task.lastStepId]
  }
}
