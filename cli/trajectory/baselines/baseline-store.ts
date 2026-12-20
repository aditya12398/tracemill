import type {
  BaselineMeasure, BaselineSet, EvidenceLink, FileBaseline, FileEvidence, FirstStep, TaskBaseline, TypeBaseline,
} from './baseline-types'

export interface FileStepTime {
  case_name: string; path: string; step_id: string; ts: number; duration_ms: number; actor_kind: string; src_file: string; src_offset: number
}

export interface BaselineStore {
  /** deletes every baseline_* row and inserts the set, in one transaction */
  replaceBaselines(set: BaselineSet): void
  indexedSessions(): { case_name: string; session_id: string }[]                       // from the session table
  stepRefs(ids: string[]): Map<string, { src_file: string; src_offset: number }>
  failureModeCounts(): { session_id: string; task_id: string; failure_mode_id: string; n: number }[]
  /** every (step, file) pair with a file, ordered by case_name, path, ts, id; one callback per pair */
  forEachFileStep(visit: (row: FileStepTime) => void): void
  baselineTasks(filter?: { typeTag?: string; mode?: string }): TaskBaseline[]           // task_id order
  baselineEvidence(taskId: string, measure?: BaselineMeasure): EvidenceLink[]            // pos order
  baselineFirstSteps(taskId: string): FirstStep[]
  baselineTypes(): TypeBaseline[]                                                       // type_tag order
  baselineFiles(filter?: { caseName?: string; limit?: number }): FileBaseline[]         // agent_ms descending, then path
  baselineFileEvidence(caseName: string, path: string): FileEvidence[]                  // duration descending
}
