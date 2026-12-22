import type { FrictionKind, ProcessEvent } from '../../hooks/process/event'
import type { GuardCall } from '../../hooks/process/guard/guard-history'

export interface GuardCallEvent { event: ProcessEvent; agent: string; call: GuardCall }

const FAILING = new Set<FrictionKind>(['permission_denial', 'hook_block', 'tool_error'])

/** the calls in a list of events, each with its agent and whether it worked: ok true, failed false, unknown null */
export class GuardCalls {
  static of(events: ProcessEvent[]): GuardCallEvent[] {
    const failed = new Set<string>()
    for (const e of events) {
      // the recorder writes a friction line next to a failed call, with the call's id plus a suffix
      if (e.event_type === 'friction' && e.friction_kind !== undefined && FAILING.has(e.friction_kind)) failed.add(e.id.slice(0, e.id.lastIndexOf(':')))
    }
    return events.filter(GuardCalls.isCall).map((event) => ({
      event,
      agent: event.actor.agent_id ?? 'main',
      call: { tool: event.raw_tool, head: event.command_head ?? '', sub: event.command_sub ?? '', files: [...(event.file_paths ?? [])], ok: GuardCalls.ok(event, failed) },
    }))
  }

  private static isCall(e: ProcessEvent): boolean {
    return e.event_type === 'tool_call' || e.event_type === 'commit'
  }

  private static ok(e: ProcessEvent, failed: Set<string>): boolean | null {
    if (failed.has(e.id) || (e.friction_kind !== undefined && FAILING.has(e.friction_kind))) return false
    if (e.outcome.status === 'ok') return true
    return e.outcome.status === 'fail' ? false : null
  }
}
