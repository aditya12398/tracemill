import type { ProcessConfig } from '../../hooks/process/config'
import { FailureModeContext } from '../failure-modes/failure-mode-context'
import type { StepRow } from '../trajectory/step-row'
import type { SpendItem } from './spend-item'

const EVIDENCE_MAX = 20

/** the tasks that spent a lot without a yield, one item each, from the high cost flags */
export class SpendFinder {
  static find(rows: StepRow[], config: ProcessConfig): SpendItem[] {
    const known = new Map(rows.map((r) => [r.id, r] as const))
    const seen = new Set<string>()
    const items: SpendItem[] = []
    for (const flag of FailureModeContext.build(rows, config).flags) {
      if (flag.kind !== 'high_cost') continue
      const evidence = flag.evidence.filter((id) => known.has(id))
      const first = evidence[0] !== undefined ? known.get(evidence[0]) : undefined
      if (!first) continue
      const key = `${first.session_id}\u001f${first.task_id}`
      if (seen.has(key)) continue
      seen.add(key)
      const steps = rows.filter((r) => r.session_id === first.session_id && r.task_id === first.task_id)
      items.push({
        sessionId: first.session_id,
        taskId: first.task_id,
        label: flag.label,
        tokens: steps.reduce((s, r) => s + r.tokens_in + r.tokens_out, 0),
        ms: steps.reduce((s, r) => s + r.duration_ms, 0),
        evidence: evidence.slice(0, EVIDENCE_MAX),
      })
    }
    return items
  }
}
