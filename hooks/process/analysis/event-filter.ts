import type { ProcessEvent } from '../event'

export interface FilterSpec {
  stages?: string[]
  actors?: ('main' | string)[]
  outcomes?: ('ok' | 'fail' | 'unknown')[]
}

export class EventFilter {
  static apply(events: ProcessEvent[], f: FilterSpec): ProcessEvent[] {
    return events.filter((e) => EventFilter.matches(e, f))
  }

  private static matches(e: ProcessEvent, f: FilterSpec): boolean {
    if (f.stages?.length && !f.stages.includes(e.stage)) return false
    if (f.actors?.length && !f.actors.some((a) => (a === 'main' ? e.actor.kind === 'main' : e.actor.agent_type === a))) return false
    if (f.outcomes?.length && !f.outcomes.includes(e.outcome.status)) return false
    return true
  }
}
