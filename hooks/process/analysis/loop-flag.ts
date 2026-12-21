import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

// friction records repeat a call that is already counted
const NOT_LOOPS = new Set<ProcessEvent['event_type']>(['model_turn', 'stage_move', 'friction'])

export class LoopFlag {
  /** repeating a step is normal work; it is a loop when the repeats keep failing */
  static isLoop(runs: ProcessEvent[], thresholds: FlagInput['config']['thresholds']): boolean {
    const counted = runs.filter((e) => !NOT_LOOPS.has(e.event_type))
    return counted.length >= thresholds.loopCount && counted.filter((e) => e.outcome.status === 'fail').length >= thresholds.loopFailures
  }

  static find(i: FlagInput): Flag[] {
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
          .filter(([, list]) => LoopFlag.isLoop(list, i.config.thresholds))
          .map(([label, list]): Flag => {
            // the evidence is the failing repeats: the rule fires on failures, so ok runs are not the loop
            const failed = list.filter((e) => e.outcome.status === 'fail')
            const evidence = (failed.length > 0 ? failed : list).slice(0, EVIDENCE_MAX).map((e) => e.id)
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
