import { DEFAULT_CONFIG, type ProcessConfig } from '../../hooks/process/config'
import type { TrajectoryStore } from '../trajectory/trajectory-store'
import type { StepRow } from '../trajectory/step-row'
import type { AssignReport } from './assign-report'
import { FailureModeContext } from './failure-mode-context'
import { FailureModeTaxonomy } from './failure-mode-taxonomy'

/** writes failure_mode_id on the steps of each session; the first rule in priority order that hits a step wins */
export class FailureModeAssigner {
  constructor(private readonly store: TrajectoryStore, private readonly config: ProcessConfig = DEFAULT_CONFIG) {}

  assignSession(sessionId: string): AssignReport {
    const rows = this.store.stepsBySession(sessionId)
    const report: AssignReport = { sessions: 1, steps_seen: rows.length, assigned: 0, by_mode: {} }
    if (rows.length === 0) return report
    const ctx = FailureModeContext.build(rows, this.config)
    const modeOf = new Map<string, string>()
    for (const rule of FailureModeTaxonomy.rules()) {
      for (const hit of rule.find(rows, ctx)) {
        if (!modeOf.has(hit.step_id)) modeOf.set(hit.step_id, hit.mode_id)
      }
    }
    const changed: StepRow[] = rows
      .filter((r) => r.failure_mode_id === '' && modeOf.has(r.id))
      .map((r) => ({ ...r, failure_mode_id: modeOf.get(r.id) as string }))
    if (changed.length === 0) return report
    this.store.transaction(() => this.store.upsertSteps(changed))
    report.assigned = changed.length
    for (const row of changed) report.by_mode[row.failure_mode_id] = (report.by_mode[row.failure_mode_id] ?? 0) + 1
    return report
  }

  assignAll(sessionIds: string[]): AssignReport {
    const total: AssignReport = { sessions: 0, steps_seen: 0, assigned: 0, by_mode: {} }
    for (const id of sessionIds) {
      const one = this.assignSession(id)
      total.sessions += one.sessions
      total.steps_seen += one.steps_seen
      total.assigned += one.assigned
      for (const [mode, n] of Object.entries(one.by_mode)) total.by_mode[mode] = (total.by_mode[mode] ?? 0) + n
    }
    return total
  }
}
