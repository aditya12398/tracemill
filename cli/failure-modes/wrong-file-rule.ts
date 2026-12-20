import { EVIDENCE_MAX } from '../../hooks/process/analysis/flags'
import { EventLine } from '../../hooks/process/event'
import type { StepRow } from '../trajectory/step-row'
import type { FailureMode } from './failure-mode'
import type { FailureModeContext } from './failure-mode-context'
import type { FailureModeRule } from './failure-mode-rule'
import type { ModeHit } from './mode-hit'

export class WrongFileRule implements FailureModeRule {
  constructor(readonly mode: FailureMode) {}

  find(rows: StepRow[], ctx: FailureModeContext): ModeHit[] {
    const known = new Set(rows.map((r) => r.id))
    return ctx.flags
      .filter((f) => f.kind === 'handoff_gap')
      .flatMap((f) => {
        // evidence[0] is the handoff itself; the steps after it are the trouble
        const evidence = f.evidence.filter((id) => known.has(id)).slice(0, EVIDENCE_MAX)
        const reason = EventLine.cut(`trouble after a handoff (${f.label})`, 200)
        return f.evidence.slice(1).filter((id) => known.has(id)).map((step_id): ModeHit => ({ step_id, mode_id: this.mode.id, reason, evidence_step_ids: evidence }))
      })
  }
}
