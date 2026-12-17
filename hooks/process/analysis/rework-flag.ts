import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

export class ReworkFlag {
  /** the stage moves into each stage, in order; every one after a stage's first is a return to it */
  static visits(events: ProcessEvent[]): Map<string, ProcessEvent[]> {
    const visits = new Map<string, ProcessEvent[]>()
    let last: string | undefined
    for (const e of events) {
      if (e.event_type !== 'stage_move' || e.stage === last) continue
      last = e.stage
      const list = visits.get(e.stage)
      if (list) list.push(e)
      else visits.set(e.stage, [e])
    }
    return visits
  }

  static find(i: FlagInput): Flag[] {
    return i.traces
      .filter((t) => t.level === 'run')
      .flatMap((t) => {
        return [...ReworkFlag.visits(t.events)]
          .filter(([, list]) => list.length > 1)
          .map(([stage, list]): Flag => {
            const evidence = list.slice(0, EVIDENCE_MAX).map((e) => e.id)
            return {
              id: `rework:${t.id}:${evidence[0]}`,
              kind: 'rework',
              trace_id: t.id,
              label: stage,
              evidence,
              at: list[list.length - 1].ts,
              measure: list.length - 1,
              unit: 'count',
            }
          })
      })
  }
}
