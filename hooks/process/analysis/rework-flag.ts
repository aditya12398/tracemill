import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

export class ReworkFlag {
  static find(i: FlagInput): Flag[] {
    return i.traces
      .filter((t) => t.level === 'run')
      .flatMap((t) => {
        const visits = new Map<string, ProcessEvent[]>()
        const moves: ProcessEvent[] = []
        for (const e of t.events) {
          if (e.event_type !== 'stage_move' || moves[moves.length - 1]?.stage === e.stage) continue
          moves.push(e)
          const list = visits.get(e.stage)
          if (list) list.push(e)
          else visits.set(e.stage, [e])
        }
        return [...visits]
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
