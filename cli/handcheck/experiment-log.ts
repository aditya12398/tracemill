import type { ExperimentInput, ExperimentRow } from './experiment-row'

export interface ExperimentLog {
  record(input: ExperimentInput): Promise<ExperimentRow>
  /** change status or text of an earlier row; appends a new line with the same id */
  update(id: string, patch: Partial<ExperimentInput>): Promise<ExperimentRow>
  /** newest line per id, oldest id first */
  list(): Promise<ExperimentRow[]>
}
