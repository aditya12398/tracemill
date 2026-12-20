import { BaseMeasure } from './base-measure'
import type { TaskFacts } from './task-facts'

/** 1 when the task ended in a commit nobody corrected, else 0 */
export class SuccessMeasure extends BaseMeasure {
  readonly axis = 'success' as const

  taskValue(task: TaskFacts): number | null {
    return task.outcome === 'committed' ? 1 : 0
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return task.outcome === 'committed' ? [] : [task.lastStepId]
  }
}
