import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

const WRITES = new Set(['Write', 'Edit'])

export class HighCostFlag {
  static find(i: FlagInput): Flag[] {
    const { costTokens, costMs } = i.config.thresholds
    return i.traces
      .filter((t) => t.level === 'task' && t.events.length > 0)
      .filter((t) => !HighCostFlag.yields(t.events))
      .map((t): { trace: typeof t; tokens: number; span: number } => ({
        trace: t,
        tokens: t.events.reduce((sum, e) => sum + e.tokens.input + e.tokens.output + e.tokens.cache_write, 0),
        span: HighCostFlag.active(t.events, i.config.thresholds.idleMs),
      }))
      .filter(({ tokens, span }) => tokens > costTokens || span > costMs)
      .map(({ trace, tokens, span }): Flag => {
        const byTokens = tokens / costTokens >= span / costMs
        // the costliest events, not the first ones (those are the session start and the prompt)
        const spent = (e: ProcessEvent): number => e.tokens.input + e.tokens.output + e.tokens.cache_write
        const evidence = byTokens
          ? [...trace.events].sort((x, y) => spent(y) - spent(x) || x.ts - y.ts).slice(0, EVIDENCE_MAX).map((e) => e.id)
          : trace.events.slice(0, EVIDENCE_MAX).map((e) => e.id)
        return {
          id: `high_cost:${trace.id}:${evidence[0]}`,
          kind: 'high_cost',
          trace_id: trace.id,
          label: byTokens ? `${tokens} tokens over ${costTokens}, no yield` : `${span} ms over ${costMs}, no yield`,
          evidence,
          at: trace.events[trace.events.length - 1].ts,
          measure: byTokens ? tokens : span,
          unit: byTokens ? 'tokens' : 'ms',
        }
      })
  }

  /** time worked: a gap longer than idleMs is time away, as in the active figure */
  private static active(events: ProcessEvent[], idleMs: number): number {
    return events.slice(1).reduce((sum, e, k) => {
      const gap = e.ts - events[k].ts
      return gap <= idleMs ? sum + gap : sum
    }, 0)
  }

  private static yields(events: ProcessEvent[]): boolean {
    let previous: number | undefined
    for (const e of events) {
      if (e.event_type === 'commit' || e.event_type === 'stage_move') return true
      if (e.event_type !== 'tool_call') continue
      if (WRITES.has(e.raw_tool) && e.outcome.status === 'ok') return true
      const passed = e.outcome.tests_passed
      if (passed === undefined) continue
      if (previous !== undefined && passed > previous) return true
      previous = passed
    }
    return false
  }
}
