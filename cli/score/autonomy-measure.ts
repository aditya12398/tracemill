import { BaseMeasure } from './base-measure'
import type { AxisMeasureResult } from './axis-measure-result'
import type { HandcheckLookup } from './handcheck-lookup'
import type { MeasureContext } from './measure-context'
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
    return Math.min(CAP, task.steps / Math.max(1, AutonomyMeasure.stepIns(task)))
  }

  /**
   * A scope pools its counts: all steps of its finished tasks over all step-ins (at least one), capped at 100.
   * Averaging per task would let a short task with no step-in score only its own length, the same as one with a step-in.
   */
  override measure(tasks: TaskFacts[], ctx: MeasureContext): AxisMeasureResult {
    const base = super.measure(tasks, ctx)
    if (base.raw === null) return base
    let steps = 0
    let stepIns = 0
    for (const t of tasks) {
      if (!t.finished || this.safeValue(t, ctx) === null) continue
      steps += t.steps
      stepIns += AutonomyMeasure.stepIns(t)
    }
    return { ...base, raw: Math.min(CAP, steps / Math.max(1, stepIns)) }
  }

  static stepIns(task: TaskFacts): number {
    return BaseMeasure.count(task.corrections) + BaseMeasure.count(task.permissionPrompts) + BaseMeasure.count(task.questions)
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return [...task.evidence.prompts, ...task.evidence.permission]
  }

  protected trustFor(): { trust: Trust; judgeId: string | null } {
    return { trust: this.handcheck.passed('correction') ? 'checked' : 'counted', judgeId: null }
  }
}
