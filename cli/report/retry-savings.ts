import type { ProcessEvent } from '../../hooks/process/event'
import { TaskTags } from '../../hooks/process/analysis/task-tags'

/** what "stop after two failures" could save: only the failed runs after the second failure of the same step in its task */
const ALLOWED = 2

export class RetrySavings {
  /** `flagged`: the step ids a repeated-failing-step rule flagged; the time of those that came after two failures of their step */
  static ms(flagged: string[], events: ProcessEvent[]): number {
    const step = (e: ProcessEvent): string => `${TaskTags.key(e)}|${e.raw_tool ?? ''}|${e.command_head ?? ''}`
    const failed = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      if (e.outcome?.status !== 'fail' || e.event_type === 'friction') continue
      const list = failed.get(step(e))
      if (list) list.push(e)
      else failed.set(step(e), [e])
    }
    const beyond = new Set<string>()
    for (const list of failed.values()) [...list].sort((a, b) => a.ts - b.ts).slice(ALLOWED).forEach((e) => beyond.add(e.id))
    const byId = new Map(events.map((e) => [e.id, e]))
    return flagged.filter((id) => beyond.has(id)).reduce((sum, id) => sum + (byId.get(id)?.duration_ms ?? 0), 0)
  }
}
