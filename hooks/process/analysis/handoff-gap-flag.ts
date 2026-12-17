import type { ProcessEvent } from '../event'
import type { Flag, FlagInput } from './flags'

const WINDOW = 5
const REREAD_MIN = 2

const order = (a: ProcessEvent, b: ProcessEvent): number => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const isHandoff = (e: ProcessEvent): boolean => e.event_type === 'context_loss' || e.event_type === 'agent_return'

/** a handoff (compaction or agent return) followed by a failed step, a correction, or files read again */
export class HandoffGapFlag {
  static find(i: FlagInput): Flag[] {
    const bySession = new Map<string, ProcessEvent[]>()
    for (const e of [...i.allEvents].sort(order)) {
      const list = bySession.get(e.session_id)
      if (list) list.push(e)
      else bySession.set(e.session_id, [e])
    }
    return [...bySession.values()].flatMap((events) => HandoffGapFlag.session(events, i))
  }

  private static session(events: ProcessEvent[], i: FlagInput): Flag[] {
    const out: Flag[] = []
    // grows as the session is walked: rescanning it at every handoff is slow on a long log
    const readBefore = new Set<string>()
    events.forEach((h, n) => {
      if (HandoffGapFlag.isMainCall(h) && i.mapper.map(h).group === 'Read code') h.file_paths.forEach((p) => readBefore.add(p))
      if (!isHandoff(h)) return
      const window = HandoffGapFlag.window(events, n)
      const failed = window.filter((e) => HandoffGapFlag.isMainCall(e) && e.outcome.status === 'fail')
      const corrected = window.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction')
      const reread = window.filter((e) => HandoffGapFlag.isMainCall(e) && i.mapper.map(e).group === 'Read code' && e.file_paths.some((p) => readBefore.has(p)))
      const parts: [string, ProcessEvent[]][] = [
        ['failed', failed],
        ['corrected', corrected],
        ['reread', reread.length >= REREAD_MIN ? reread : []],
      ]
      const happened = parts.filter(([, list]) => list.length > 0)
      if (happened.length === 0) return
      const triggered = new Set(happened.flatMap(([, list]) => list))
      const evidence = window.filter((e) => triggered.has(e))
      out.push({
        id: `handoff_gap:${h.session_id}:${h.id}`,
        kind: 'handoff_gap',
        trace_id: `${h.session_id}/${h.task_id}`,
        label: happened.map(([name]) => name).join('+'),
        evidence: [h.id, ...evidence.map((e) => e.id)],
        at: evidence[evidence.length - 1].ts,
        measure: triggered.size,
        unit: 'count',
      })
    })
    return out
  }

  /** the events after the handoff, up to and including the fifth main call, stopping at the next handoff */
  private static window(events: ProcessEvent[], n: number): ProcessEvent[] {
    const taken: ProcessEvent[] = []
    let calls = 0
    for (let k = n + 1; k < events.length && calls < WINDOW; k++) {
      const e = events[k]
      if (isHandoff(e)) break
      if (HandoffGapFlag.isMainCall(e)) calls += 1
      taken.push(e)
    }
    return taken
  }

  private static isMainCall(e: ProcessEvent): boolean {
    return e.event_type === 'tool_call' && e.actor.kind === 'main'
  }
}
