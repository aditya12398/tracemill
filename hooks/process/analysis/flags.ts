import type { ActivityMapper } from '../activity-map'
import type { ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import type { Trace } from './trace-builder'

export type FlagKind = 'idle_wait' | 'user_wait' | 'loop' | 'rework' | 'high_cost' | 'deviation' | 'context_break' | 'drift' | 'handoff_gap'

export interface Flag {
  id: string
  kind: FlagKind
  trace_id: string
  label: string
  evidence: string[]
  at: number
  measure: number
  unit: 'ms' | 'count' | 'tokens'
}

export interface FlagInput {
  traces: Trace[]
  allEvents: ProcessEvent[]
  mapper: ActivityMapper
  config: ProcessConfig
}

export const EVIDENCE_MAX = 20
