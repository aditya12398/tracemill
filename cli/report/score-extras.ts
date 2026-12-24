import type { AppliedRule } from '../../hooks/process/analysis/rule-effect'
import { SuccessMeasure } from '../score/success-measure'
import type { TaskFacts } from '../score/task-facts'

export interface ScoredStretch {
  score: number
  tasks: number
}

export interface ScoreExtrasData {
  /** task keys the scorer's Success counts as 0 */
  unsuccessful: string[]
  /** per applied rule: the tasks started before it and after it, each scored together */
  rules: Array<{ id: string; before: ScoredStretch | null; after: ScoredStretch | null }>
}

/** What the Score page shows that only the scorer can say. Run at build time, over the project's tasks. */
export class ScoreExtras {
  static of(tasks: TaskFacts[], applied: AppliedRule[], score: (subset: TaskFacts[]) => number | null, success: SuccessMeasure = new SuccessMeasure()): ScoreExtrasData {
    const stretch = (subset: TaskFacts[]): ScoredStretch | null => {
      // Success and the score average finished tasks only, so those are the ones counted here
      const finished = subset.filter((t) => t.finished).length
      const value = finished === 0 ? null : score(subset)
      return value === null ? null : { score: value, tasks: finished }
    }
    return {
      unsuccessful: tasks.filter((t) => t.finished && success.taskValue(t) === 0).map((t) => t.taskId),
      rules: applied.map((r) => ({
        id: r.id,
        before: stretch(tasks.filter((t) => t.started < r.ts)),
        after: stretch(tasks.filter((t) => t.started >= r.ts)),
      })),
    }
  }
}
