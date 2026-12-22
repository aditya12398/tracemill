import type { BaselineStore } from './baselines/baseline-store'
import type { SignalQueries } from './signal-queries'
import type { IngestCursor, StepRow } from './step-row'
import type { TaskStore } from './task-store'

export interface TrajectoryStore extends TaskStore, SignalQueries, BaselineStore {
  open(path: string, options?: { readonly?: boolean }): void   // creates and migrates unless readonly
  close(): void
  schemaVersion(): number
  transaction<T>(work: () => T): T
  upsertSteps(rows: StepRow[]): void
  /** sets or clears failure_mode_id; upsert never overwrites a value, so rule changes need this */
  setFailureModes(updates: { id: string; mode: string }[]): void
  countSteps(): number
  countSessions(): number                      // distinct session_id
  sessionIds(): string[]                       // distinct non-empty session_id, sorted
  stepIds(): string[]                          // all ids, sorted (for restore checks)
  stepsBySession(sessionId: string): StepRow[] // ts ascending
  stepsByFile(path: string, limit: number): StepRow[]      // newest first
  stepsByMode(failureModeId: string, limit: number): StepRow[] // newest first
  sampleSteps(count: number, seed: number): StepRow[]  // the same count and seed on the same database give the same rows
  cursor(file: string): IngestCursor | null
  setCursor(cursor: IngestCursor): void
  deleteCursors(): void
  /** ids of a session's steps first read from a log whose path ends like this (the data folder may have moved) */
  stepIdsOfLog(sessionId: string, tail: string): string[]
  deleteSteps(ids: string[]): void
}
