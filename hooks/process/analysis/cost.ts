import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'

export interface CostRow {
  key: string
  calls: number
  input: number
  output: number
  cache_read: number
  cache_write: number
  ms: number
}

export type CostDimension = 'activity' | 'agent_type' | 'model' | 'stage'

const MODEL_TURN_OR_TOOL = new Set<ProcessEvent['event_type']>(['model_turn', 'tool_call'])

export class CostReport {
  static by(events: ProcessEvent[], dim: CostDimension, mapper: ActivityMapper): CostRow[] {
    const rows = new Map<string, CostRow>()
    for (const e of events) {
      const key = CostReport.key(e, dim, mapper)
      const row = rows.get(key) ?? CostReport.empty(key)
      CostReport.add(row, e)
      rows.set(key, row)
    }
    return [...rows.values()].sort((a, b) => b.output - a.output || CostReport.text(a.key, b.key))
  }

  static total(events: ProcessEvent[]): CostRow {
    const row = CostReport.empty('total')
    for (const e of events) CostReport.add(row, e)
    return row
  }

  private static key(e: ProcessEvent, dim: CostDimension, mapper: ActivityMapper): string {
    if (dim === 'activity') {
      const a = mapper.map(e)
      return `${a.group}/${a.step}`
    }
    if (dim === 'agent_type') return e.actor.agent_type || 'main'
    if (dim === 'model') return e.actor.model || 'unknown'
    return e.stage
  }

  private static empty(key: string): CostRow {
    return { key, calls: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, ms: 0 }
  }

  private static add(row: CostRow, e: ProcessEvent): void {
    const t = e.tokens
    if (t.input + t.output + t.cache_read + t.cache_write > 0 || MODEL_TURN_OR_TOOL.has(e.event_type)) row.calls += 1
    row.input += t.input
    row.output += t.output
    row.cache_read += t.cache_read
    row.cache_write += t.cache_write
    row.ms += Math.max(0, e.duration_ms)
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
