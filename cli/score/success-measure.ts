import { BaseMeasure } from './base-measure'
import type { TaskFacts } from './task-facts'

/** 1 when the task ended in a commit nobody corrected; 0 when it was corrected, failing or ended unverified after a verified try; left out when the work never had a result to check (a question, research, still going) */
export class SuccessMeasure extends BaseMeasure {
  readonly axis = 'success' as const

  taskValue(task: TaskFacts): number | null {
    if (task.resultsRecorded === false) return null
    if (task.commitsRecorded === false && task.outcome === 'none') return task.finalTests === 'pass' ? 1 : null
    if (task.outcome === 'none' && task.verified === false) return null
    return task.outcome === 'committed' ? 1 : 0
  }

  protected missingReasonFor(tasks: TaskFacts[]): string | undefined {
    const finished = tasks.filter((t) => t.finished)
    if (finished.length === 0 || !finished.every((t) => t.resultsRecorded === false)) return undefined
    return 'No commits or test results were recorded for this project, so success cannot be measured.'
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return task.outcome === 'committed' ? [] : [task.lastStepId]
  }
}
