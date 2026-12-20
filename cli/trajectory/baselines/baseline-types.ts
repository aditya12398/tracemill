export type BaselineMeasure = 'correction' | 'loop' | 'rework' | 'span'      // 'span': first and last event of the task (C5, C6)
export type Confidence = 'locked' | 'low'

export interface EvidenceLink { task_id: string; measure: BaselineMeasure; pos: number; step_id: string; src_file: string; src_offset: number }

export interface TaskBaseline {
  task_id: string; session_id: string; case_name: string; type_tag: string; mode: string; outcome: string; finished: boolean
  corrections: number; loops: number; rework: number; mistakes: number            // mistakes = corrections + loops + rework
  correction_conf: Confidence; loop_conf: Confidence; rework_conf: Confidence
  first5_count: number                                                              // 0 to 5
  wall_ms: number; active_ms: number; tokens_in: number; tokens_out: number; cache_read: number; cache_write: number
  failure_modes: string                                                             // 'id:n,id:n' sorted by id; '' when none
}

export interface FirstStep {
  task_id: string; pos: number; step_id: string; activity_group: string; activity_step: string; tool: string; outcome: string
  files: number; src_file: string; src_offset: number
}

export interface TypeBaseline {
  type_tag: string; tasks: number; finished_tasks: number
  wall_ms_total: number; wall_ms_median: number; active_ms_total: number; active_ms_median: number
  tokens_total: number; tokens_median: number                                       // tokens = in + out
}

export interface FileBaseline { case_name: string; path: string; touches: number; agent_ms: number; subagent_ms: number; union_ms: number }
export interface FileEvidence { case_name: string; path: string; pos: number; step_id: string; src_file: string; src_offset: number; duration_ms: number }

export interface BaselineSet {
  tasks: TaskBaseline[]; evidence: EvidenceLink[]; firstSteps: FirstStep[]; types: TypeBaseline[]
  files: FileBaseline[]; fileEvidence: FileEvidence[]; computedAt: number
}

export interface BaselineReport { tasks: number; evidence: number; files: number; types: number; lowConfidence: string[] }   // detector names that are not locked
