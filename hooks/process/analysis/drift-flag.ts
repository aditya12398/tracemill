import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX, type Flag, type FlagInput } from './flags'
import type { Trace } from './trace-builder'

const TEST_PATH = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[a-z]+$|(^|\/)test_[^/]*\.py$|_test\.(py|go)$/
const EDITS = new Set(['Edit code', 'Edit test'])

/** work that wandered: a test changed after a failure with no source change, or a stretch of calls with no progress */
export class DriftFlag {
  static find(i: FlagInput): Flag[] {
    return i.traces
      .filter((t) => t.level === 'task')
      .flatMap((t) => {
        const main = [...t.events].filter((e) => e.actor.kind === 'main').sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        return [...DriftFlag.testFirst(t, main, i), ...DriftFlag.stalls(t, main, i)]
      })
  }

  private static testFirst(t: Trace, main: ProcessEvent[], i: FlagInput): Flag[] {
    const out: Flag[] = []
    let failed: ProcessEvent | null = null
    for (const e of main) {
      const group = i.mapper.map(e).group
      if (group === 'Run tests') {
        if (e.outcome.status === 'fail') failed = e
        else if (e.outcome.status === 'ok') failed = null
        continue
      }
      if (!EDITS.has(group) || e.file_paths.length === 0 || failed === null) continue
      if (e.file_paths.every((p) => TEST_PATH.test(p))) {
        out.push({
          id: `drift:${t.id}:test_first:${failed.id}`,
          kind: 'drift',
          trace_id: t.id,
          label: 'test_first',
          evidence: [failed.id, e.id],
          at: e.ts,
          measure: 1,
          unit: 'count',
        })
      }
      failed = null
    }
    return out
  }

  private static stalls(t: Trace, main: ProcessEvent[], i: FlagInput): Flag[] {
    const limit = i.config.thresholds.stallCalls
    const out: Flag[] = []
    let run: ProcessEvent[] = []
    const finish = (at?: number): void => {
      if (run.length >= limit) {
        const calls = run.slice(0, EVIDENCE_MAX).map((e) => e.id)
        out.push({
          id: `drift:${t.id}:stall:${calls[0]}`,
          kind: 'drift',
          trace_id: t.id,
          label: 'stall',
          evidence: calls,
          at: at ?? run[run.length - 1].ts,
          measure: run.length,
          unit: 'count',
        })
      }
      run = []
    }
    for (const e of main) {
      if (e.event_type === 'commit' || e.event_type === 'stage_move') {
        finish()
        continue
      }
      if (e.event_type !== 'tool_call') continue
      const group = i.mapper.map(e).group
      if (EDITS.has(group)) {
        finish(e.ts)
        continue
      }
      if (group === 'Run tests' && e.outcome.status === 'ok') {
        finish()
        continue
      }
      run.push(e)
    }
    finish()
    return out
  }
}
