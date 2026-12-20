import type { FailureMode } from './failure-mode'
import { FrictionModeRule } from './friction-mode-rule'

export class ToolErrorRule extends FrictionModeRule {
  constructor(mode: FailureMode) {
    super(mode, 'tool_error', 'a tool call failed')
  }
}
