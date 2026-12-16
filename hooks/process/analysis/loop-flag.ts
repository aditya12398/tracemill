import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

const NOT_LOOPS = new Set<ProcessEvent['event_type']>(['model_turn', 'stage_move'])

export class LoopFlag {
  static find(i: FlagInput): Flag[] {
    const limit = i.config.thresholds.loopCount
    return i.traces
      .filter((t) => t.level === 'task')
      .flatMap((t) => {
        const groups = new Map<string, ProcessEvent[]>()
        for (const e of t.events) {
          if (NOT_LOOPS.has(e.event_type)) continue
          const a = i.mapper.map(e)
          const key = `${a.group}/${a.step}`
          const list = groups.get(key)
          if (list) list.push(e)
          else groups.set(key, [e])
        }
        return [...groups]
          .filter(([, list]) => list.length >= limit)
          .map(([label, list]): Flag => {
            const evidence = list.slice(0, EVIDENCE_MAX).map((e) => e.id)
            return {
              id: `loop:${t.id}:${evidence[0]}`,
              kind: 'loop',
              trace_id: t.id,
              label,
              evidence,
              at: list[list.length - 1].ts,
              measure: list.length,
              unit: 'count',
            }
          })
      })
  }
}
