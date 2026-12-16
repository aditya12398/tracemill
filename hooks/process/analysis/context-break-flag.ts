import type { Flag, FlagInput } from './flags'

export class ContextBreakFlag {
  static find(i: FlagInput): Flag[] {
    return i.allEvents
      .filter((e) => e.event_type === 'context_loss')
      .map((e): Flag => {
        const trace = `${e.session_id}/${e.task_id}`
        return {
          id: `context_break:${trace}:${e.id}`,
          kind: 'context_break',
          trace_id: trace,
          label: e.context_loss_kind ?? 'context_loss',
          evidence: [e.id],
          at: e.ts,
          measure: 0,
          unit: 'count',
        }
      })
  }
}
