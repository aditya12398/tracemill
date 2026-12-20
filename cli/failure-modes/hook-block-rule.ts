import type { FailureMode } from './failure-mode'
import { FrictionModeRule } from './friction-mode-rule'

export class HookBlockRule extends FrictionModeRule {
  constructor(mode: FailureMode) {
    super(mode, 'hook_block', 'a hook blocked the call')
  }
}
