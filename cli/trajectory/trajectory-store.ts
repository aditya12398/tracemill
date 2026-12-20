import type { IngestCursor, StepRow } from './step-row'
import type { TaskStore } from './task-store'

export interface TrajectoryStore extends TaskStore {
  open(path: string, options?: { readonly?: boolean }): void   // creates and migrates unless readonly
  close(): void
  schemaVersion(): number
  transaction<T>(work: () => T): T
  upsertSteps(rows: StepRow[]): void
  countSteps(): number
  countSessions(): number                      // distinct session_id
  stepIds(): string[]                          // all ids, sorted (for restore checks)
  stepsBySession(sessionId: string): StepRow[] // ts ascending
  stepsByFile(path: string, limit: number): StepRow[]      // newest first
  stepsByMode(failureModeId: string, limit: number): StepRow[] // newest first
  cursor(file: string): IngestCursor | null
  setCursor(cursor: IngestCursor): void
  deleteCursors(): void
}
