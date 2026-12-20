import { ActivityMapper } from '../../../hooks/process/activity-map'
import { EVIDENCE_MAX } from '../../../hooks/process/analysis/flags'
import { LoopFlag } from '../../../hooks/process/analysis/loop-flag'
import { ReworkFlag } from '../../../hooks/process/analysis/rework-flag'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import type { ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

export interface MistakeIds { correction: string[]; loop: string[]; rework: string[] }

/** the event ids behind the mistake counts of each task, with the same detectors that count them */
export class MistakeEvidence {
  /** keyed by task key; ids in time order, at most EVIDENCE_MAX per measure; a task with none may be absent */
  static of(events: ProcessEvent[], config: ProcessConfig): Map<string, MistakeIds> {
    const sorted = [...events].sort((a, b) => a.ts - b.ts)
    const input = { traces: TraceBuilder.build(sorted, 'task'), allEvents: sorted, mapper: ActivityMapper.shared(config.mapping), config }
    const out = new Map<string, MistakeIds>()
    const slot = (key: string): MistakeIds => {
      let ids = out.get(key)
      if (!ids) out.set(key, (ids = { correction: [], loop: [], rework: [] }))
      return ids
    }
    for (const e of sorted) {
      if (e.event_type === 'user_prompt' && e.prompt_tag === 'correction' && e.actor.kind === 'main') slot(TaskTags.key(e)).correction.push(e.id)
    }
    for (const flag of LoopFlag.find(input)) slot(flag.trace_id).loop.push(...flag.evidence)
    for (const trace of TraceBuilder.build(sorted, 'run')) {
      for (const list of ReworkFlag.visits(trace.events).values()) {
        for (const e of list.slice(1)) slot(TaskTags.key(e)).rework.push(e.id)
      }
    }
    for (const ids of out.values()) {
      ids.correction = ids.correction.slice(0, EVIDENCE_MAX)
      ids.loop = [...new Set(ids.loop)].slice(0, EVIDENCE_MAX)
      ids.rework = ids.rework.slice(0, EVIDENCE_MAX)
    }
    return out
  }
}
