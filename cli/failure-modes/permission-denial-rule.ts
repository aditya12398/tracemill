import type { FailureMode } from './failure-mode'
import { FrictionModeRule } from './friction-mode-rule'

export class PermissionDenialRule extends FrictionModeRule {
  constructor(mode: FailureMode) {
    super(mode, 'permission_denial', 'a tool call was denied')
  }
}
