import type { FrictionKind } from '../../hooks/process/event'
import type { StepRow } from '../trajectory/step-row'
import type { FailureMode } from './failure-mode'
import type { FailureModeContext } from './failure-mode-context'
import type { FailureModeRule } from './failure-mode-rule'
import type { ModeHit } from './mode-hit'

/** a step whose friction record has one kind is the mode; the row itself is the hit */
export abstract class FrictionModeRule implements FailureModeRule {
  constructor(readonly mode: FailureMode, private readonly kind: FrictionKind, private readonly reason: string) {}

  find(rows: StepRow[], _ctx: FailureModeContext): ModeHit[] {
    return rows
      .filter((r) => r.friction_kind === this.kind)
      .map((r): ModeHit => ({ step_id: r.id, mode_id: this.mode.id, reason: this.reason, evidence_step_ids: [r.id] }))
  }
}
