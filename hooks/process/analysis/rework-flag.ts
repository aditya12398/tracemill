import type { ProcessEvent } from '../event'
import { EVIDENCE_MAX } from './flags'
import type { Flag, FlagInput } from './flags'

export class ReworkFlag {
  /** a commit closes a piece of work: the next work entering the same stages starts afresh */
  static isCommit(e: ProcessEvent): boolean {
    return e.event_type === 'commit' || (e.raw_tool === 'Bash' && e.command_head === 'git' && e.command_sub === 'commit')
  }

  /** the stage moves that go back to a stage already entered since the last commit, by stage, in order */
  static returns(events: ProcessEvent[]): Map<string, ProcessEvent[]> {
    const out = new Map<string, ProcessEvent[]>()
    let seen = new Set<string>()
    let last: string | undefined
    for (const e of events) {
      if (ReworkFlag.isCommit(e)) {
        seen = new Set()
        last = undefined
        continue
      }
      if (e.event_type !== 'stage_move' || e.stage === last) continue
      last = e.stage
      if (seen.has(e.stage)) {
        const list = out.get(e.stage)
        if (list) list.push(e)
        else out.set(e.stage, [e])
      }
      seen.add(e.stage)
    }
    return out
  }

  static find(i: FlagInput): Flag[] {
    return i.traces
      .filter((t) => t.level === 'run')
      .flatMap((t) => {
        return [...ReworkFlag.returns(t.events)].map(([stage, list]): Flag => {
          const evidence = list.slice(0, EVIDENCE_MAX).map((e) => e.id)
          return {
            id: `rework:${t.id}:${evidence[0]}`,
            kind: 'rework',
            trace_id: t.id,
            label: stage,
            evidence,
            at: list[list.length - 1].ts,
            measure: list.length,
            unit: 'count',
          }
        })
      })
  }
}
