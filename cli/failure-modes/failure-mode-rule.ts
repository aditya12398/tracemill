import type { StepRow } from '../trajectory/step-row'
import type { FailureModeContext } from './failure-mode-context'
import type { FailureMode } from './failure-mode'
import type { ModeHit } from './mode-hit'

export interface FailureModeRule {
  readonly mode: FailureMode
  find(rows: StepRow[], ctx: FailureModeContext): ModeHit[]
}
