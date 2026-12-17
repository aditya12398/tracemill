import type { ProcessEvent } from '../event'
import { TaskTags } from './task-tags'

export interface FilterSpec {
  stages?: string[]
  actors?: ('main' | string)[]
  outcomes?: ('ok' | 'fail' | 'unknown')[]
  /** keeps the whole of each task that carries any of these; see TaskTags */
  tags?: string[]
}

export class EventFilter {
  static apply(events: ProcessEvent[], f: FilterSpec): ProcessEvent[] {
    const tagged = f.tags?.length ? TaskTags.tasks(events, f.tags) : null
    return events.filter((e) => (tagged === null || tagged.has(TaskTags.key(e))) && EventFilter.matches(e, f))
  }

  private static matches(e: ProcessEvent, f: FilterSpec): boolean {
    if (f.stages?.length && !f.stages.includes(e.stage)) return false
    if (f.actors?.length && !f.actors.some((a) => (a === 'main' ? e.actor.kind === 'main' : e.actor.agent_type === a))) return false
    if (f.outcomes?.length && !f.outcomes.includes(e.outcome.status)) return false
    return true
  }
}
