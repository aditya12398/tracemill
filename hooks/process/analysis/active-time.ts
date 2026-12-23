import type { ProcessEvent } from '../event'

export interface TimeStep {
  /** ms since the same session's event before this one; 0 for a session's first */
  gap: number
  /** the part of the gap that is active time */
  worked: number
}

/** Active time, the one way Compare and Overview count it: from your request to the next one, long pauses left out. */
export class ActiveTime {
  /** the step into each event, by event id */
  static steps(events: ProcessEvent[], idleMs: number): Map<string, TimeStep> {
    const steps = new Map<string, TimeStep>()
    const lastTs = new Map<string, number>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      const gap = e.ts - (lastTs.get(e.session_id) ?? e.ts)
      lastTs.set(e.session_id, e.ts)
      // the wait before a new request is not work; a stage change is, though the recorder starts a new task there
      const asked = e.event_type === 'user_prompt' && e.prompt_tag === 'new_request'
      steps.set(e.id, { gap, worked: !asked && gap <= idleMs ? gap : 0 })
    }
    return steps
  }
}
