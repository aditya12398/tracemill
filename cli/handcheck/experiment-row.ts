export type ExperimentStatus = 'open' | 'unmet' | 'failed_capture' | 'resolved'

export interface ExperimentRow {
  id: string
  ts: number
  claim: string            // what we said would work, e.g. "mode loop: precision >= 90% and Wilson lower >= 80% on 30"
  hypothesis: string       // why we thought so
  status: ExperimentStatus
  failure_reason: string   // '' unless unmet or failed_capture
  next_approach: string    // what to try next, '' when resolved
}

export type ExperimentInput = Omit<ExperimentRow, 'id' | 'ts'>
