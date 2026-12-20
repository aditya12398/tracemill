import { EVIDENCE_MAX } from '../../hooks/process/analysis/flags'
import { EventLine } from '../../hooks/process/event'
import type { StepRow } from '../trajectory/step-row'
import type { FailureMode } from './failure-mode'
import type { FailureModeContext } from './failure-mode-context'
import type { FailureModeRule } from './failure-mode-rule'
import type { ModeHit } from './mode-hit'

export class ReworkRule implements FailureModeRule {
  constructor(readonly mode: FailureMode) {}

  find(rows: StepRow[], ctx: FailureModeContext): ModeHit[] {
    const known = new Set(rows.map((r) => r.id))
    return ctx.flags
      .filter((f) => f.kind === 'rework')
      .flatMap((f) => {
        const evidence = f.evidence.filter((id) => known.has(id)).slice(0, EVIDENCE_MAX)
        const reason = EventLine.cut(`returned to stage ${f.label} ${f.measure} time(s)`, 200)
        return evidence.map((step_id): ModeHit => ({ step_id, mode_id: this.mode.id, reason, evidence_step_ids: evidence }))
      })
  }
}
