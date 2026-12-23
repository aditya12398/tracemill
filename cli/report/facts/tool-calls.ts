import { FailureEcho } from '../../../hooks/process/failure-echo'
import type { ProcessEvent } from '../../../hooks/process/event'

/**
 * The one rule for what a call is, so every page counts calls and failed calls the same way:
 * a tool call, or a call that was stopped or failed and was logged only as friction (a hook block, a permission denial).
 * The echo of a failed call (FailureEcho) and a retry mark are not calls.
 */
export class ToolCalls {
  static is(e: ProcessEvent): boolean {
    if (e.event_type === 'tool_call') return true
    return e.event_type === 'friction' && !FailureEcho.is(e) && e.friction_kind !== 'retry'
  }

  static of(events: ProcessEvent[]): ProcessEvent[] {
    return events.filter(ToolCalls.is)
  }

  static failed(events: ProcessEvent[]): ProcessEvent[] {
    return events.filter((e) => ToolCalls.is(e) && e.outcome.status === 'fail')
  }
}
