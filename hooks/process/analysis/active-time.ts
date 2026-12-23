import type { ProcessEvent } from '../event'
import { MachineText } from './machine-text'

/**
 * Active time, the one way every page counts it: from your request to the next one, long pauses left out.
 * A clock is fed events in time order, so a caller counts inside the pass it already makes.
 */
export class ActiveTime {
  private readonly last = new Map<string, number>()

  constructor(private readonly idleMs: number) {}

  /** the boundary: a new request of yours. A stage change is not one, though the recorder starts a new task there */
  static startsRequest(e: ProcessEvent): boolean {
    return e.event_type === 'user_prompt' && e.prompt_tag === 'new_request' && !MachineText.is(e.intent)
  }

  /** the events of each request: a new group at a new request, and each session on its own */
  static requests(events: ProcessEvent[]): ProcessEvent[][] {
    const groups: ProcessEvent[][] = []
    const open = new Map<string, ProcessEvent[]>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      let group = open.get(e.session_id)
      if (group === undefined || ActiveTime.startsRequest(e)) {
        group = []
        groups.push(group)
        open.set(e.session_id, group)
      }
      group.push(e)
    }
    return groups
  }

  /** ms since the same session's event before this one; 0 for a session's first */
  gap(e: ProcessEvent): number {
    const gap = e.ts - (this.last.get(e.session_id) ?? e.ts)
    this.last.set(e.session_id, e.ts)
    return gap
  }

  /** the part of the gap into `e` that is active time */
  worked(e: ProcessEvent, gap: number): number {
    return gap <= this.idleMs && !ActiveTime.startsRequest(e) ? gap : 0
  }
}
