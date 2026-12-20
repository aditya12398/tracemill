import { BaseMeasure } from './base-measure'
import type { GoalCheckSource } from './goal-check-source'
import type { TaskFacts } from './task-facts'
import type { Trust } from './trust'

const MIN_VERDICTS = 3

/** how clean the result was: corrections, reverts, failing final tests, and the AI check when it has enough answers */
export class QualityMeasure extends BaseMeasure {
  readonly axis = 'quality' as const

  constructor(private readonly goalChecks: GoalCheckSource) {
    super()
  }

  taskValue(task: TaskFacts): number | null {
    if (task.outcome === 'none' && task.finalTests === 'none') return null
    const counted = Math.min(1, Math.max(0,
      1 - 0.4 * Number(task.corrections > 0) - 0.3 * Number(task.reverts > 0) - 0.3 * Number(task.finalTests === 'fail')))
    const share = this.yesShare(task)
    return share === null ? counted : 0.7 * counted + 0.3 * share
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return [...task.evidence.prompts, ...task.evidence.reverts]
  }

  protected trustFor(tasks: TaskFacts[]): { trust: Trust; judgeId: string | null } {
    const id = this.goalChecks.judgeId()
    if (id !== null && tasks.some((t) => this.yesShare(t) !== null)) return { trust: 'ai-judged', judgeId: id }
    return { trust: 'counted', judgeId: null }
  }

  /** yes / (yes + no) when the judge answered at least 3 times (unsure ignored), else null */
  private yesShare(task: TaskFacts): number | null {
    if (this.goalChecks.judgeId() === null) return null
    const v = this.goalChecks.verdictsFor(task.taskId)
    if (v === null || !(v.yes + v.no >= MIN_VERDICTS)) return null
    return v.yes / (v.yes + v.no)
  }
}
