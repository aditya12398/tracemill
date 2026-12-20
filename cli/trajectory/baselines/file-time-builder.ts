import type { BaselineStore } from './baseline-store'
import type { FileBaseline, FileEvidence } from './baseline-types'
import type { FileStepTime } from './baseline-store'

const EVIDENCE_PER_FILE = 20

interface Group {
  case_name: string; path: string; touches: number; agent_ms: number; subagent_ms: number; union_ms: number
  end: number
  top: FileStepTime[]
}

/** per file: touches, summed step time, sub-agent time, and the non-overlapping union, with the longest steps as evidence */
export class FileTimeBuilder {
  constructor(private readonly store: BaselineStore) {}

  build(): { files: FileBaseline[]; evidence: FileEvidence[] } {
    const files: FileBaseline[] = []
    const evidence: FileEvidence[] = []
    let group: Group | null = null
    const flush = (): void => {
      if (!group) return
      const { top, end: _end, ...file } = group
      files.push(file)
      top.forEach((r, i) => evidence.push({
        case_name: r.case_name, path: r.path, pos: i + 1, step_id: r.step_id, src_file: r.src_file, src_offset: r.src_offset, duration_ms: r.duration_ms,
      }))
    }
    this.store.forEachFileStep((row) => {
      if (!group || group.case_name !== row.case_name || group.path !== row.path) {
        flush()
        group = { case_name: row.case_name, path: row.path, touches: 0, agent_ms: 0, subagent_ms: 0, union_ms: 0, end: -Infinity, top: [] }
      }
      group.touches++
      group.agent_ms += row.duration_ms
      if (row.actor_kind === 'agent') group.subagent_ms += row.duration_ms
      if (row.duration_ms > 0) {
        const end = row.ts + row.duration_ms
        group.union_ms += Math.max(0, end - Math.max(row.ts, group.end))
        if (end > group.end) group.end = end
      }
      FileTimeBuilder.keep(group.top, row)
    })
    flush()
    return { files, evidence }
  }

  /** longest first; ties by ts, then id; at most EVIDENCE_PER_FILE */
  private static keep(top: FileStepTime[], row: FileStepTime): void {
    if (top.length === EVIDENCE_PER_FILE && FileTimeBuilder.before(top[top.length - 1]!, row)) return
    let i = top.length
    while (i > 0 && FileTimeBuilder.before(row, top[i - 1]!)) i--
    top.splice(i, 0, row)
    if (top.length > EVIDENCE_PER_FILE) top.pop()
  }

  private static before(a: FileStepTime, b: FileStepTime): boolean {
    if (a.duration_ms !== b.duration_ms) return a.duration_ms > b.duration_ms
    if (a.ts !== b.ts) return a.ts < b.ts
    return a.step_id < b.step_id
  }
}
