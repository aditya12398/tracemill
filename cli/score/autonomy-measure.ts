import { BaseMeasure } from './base-measure'
import type { HandcheckLookup } from './handcheck-lookup'
import type { TaskFacts } from './task-facts'
import type { Trust } from './trust'

const CAP = 100

/** steps the agent took per time the user had to step in; capped at 100 */
export class AutonomyMeasure extends BaseMeasure {
  readonly axis = 'autonomy' as const

  constructor(private readonly handcheck: HandcheckLookup) {
    super()
  }

  taskValue(task: TaskFacts): number | null {
    if (!task.signalsRecorded || !(task.steps > 0)) return null
    const interventions = BaseMeasure.count(task.corrections) + BaseMeasure.count(task.permissionPrompts) + BaseMeasure.count(task.questions)
    return Math.min(CAP, task.steps / Math.max(1, interventions))
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return [...task.evidence.prompts, ...task.evidence.permission]
  }

  protected trustFor(): { trust: Trust; judgeId: string | null } {
    return { trust: this.handcheck.passed('correction') ? 'checked' : 'counted', judgeId: null }
  }
}
