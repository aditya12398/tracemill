import type { ProcessEvent } from '../event'
import type { ProcessConfig } from '../config'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

export class DeviationFlag {
  static find(i: FlagInput): Flag[] {
    return i.traces
      .filter((t) => t.level === 'run' && t.events.some((e) => e.event_type === 'stage_move'))
      .flatMap((t) => DeviationFlag.moves(t.events).flatMap((pair) => {
        const [from, to] = pair
        return DeviationFlag.allowed(from.stage, to.stage, i.config) ? [] : [DeviationFlag.flag(t.id, from, to)]
      }))
  }

  private static moves(events: ProcessEvent[]): [ProcessEvent, ProcessEvent][] {
    const sequence: ProcessEvent[] = []
    for (const e of events) {
      if (e.event_type !== 'stage_move' || sequence[sequence.length - 1]?.stage === e.stage) continue
      sequence.push(e)
    }
    return sequence.slice(1).map((to, k): [ProcessEvent, ProcessEvent] => [sequence[k], to])
  }

  private static allowed(from: string, to: string, config: ProcessConfig): boolean {
    const j = config.stageOrder.indexOf(from)
    const i = config.stageOrder.indexOf(to)
    if (j < 0 || i < 0) return true
    if (i === j + 1) return true
    if (i > j && config.stageOrder.slice(j + 1, i).every((s) => config.allowedSkips.includes(s))) return true
    return config.allowedLoops.some(([a, b]) => (a === from && b === to) || (a === to && b === from))
  }

  private static flag(traceId: string, from: ProcessEvent, to: ProcessEvent): Flag {
    const evidence = [from.id, to.id].slice(0, EVIDENCE_MAX)
    return {
      id: `deviation:${traceId}:${evidence[0]}`,
      kind: 'deviation',
      trace_id: traceId,
      label: `${from.stage} -> ${to.stage}`,
      evidence,
      at: to.ts,
      measure: 1,
      unit: 'count',
    }
  }
}
