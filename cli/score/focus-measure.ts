import { BaseMeasure } from './base-measure'
import type { HandcheckLookup } from './handcheck-lookup'
import type { TaskFacts } from './task-facts'
import type { Trust } from './trust'

/** share of steps that were not part of a loop or rework */
export class FocusMeasure extends BaseMeasure {
  readonly axis = 'focus' as const

  constructor(private readonly handcheck: HandcheckLookup) {
    super()
  }

  taskValue(task: TaskFacts): number | null {
    if (!(task.steps > 0)) return null
    return Math.min(1, Math.max(0, 1 - BaseMeasure.count(task.unfocusedSteps) / task.steps))
  }

  protected evidenceOf(task: TaskFacts): string[] {
    return task.evidence.unfocused
  }

  protected trustFor(): { trust: Trust; judgeId: string | null } {
    const checked = this.handcheck.passed('mode:loop') && this.handcheck.passed('mode:rework')
    return { trust: checked ? 'checked' : 'counted', judgeId: null }
  }
}
