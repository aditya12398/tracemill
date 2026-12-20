import { BaseMeasure } from './base-measure'
import type { TaskFacts } from './task-facts'

/** share of steps that neither failed nor repeated the step before */
export class ReliabilityMeasure extends BaseMeasure {
  readonly axis = 'reliability' as const

  taskValue(task: TaskFacts): number | null {
    if (!(task.steps > 0)) return null
    const bad = BaseMeasure.count(task.failedSteps) + BaseMeasure.count(task.repeatedSteps)
    return Math.min(1, Math.max(0, 1 - bad / task.steps))
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return [...task.evidence.failed, ...task.evidence.repeated]
  }
}
