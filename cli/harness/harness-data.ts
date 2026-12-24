import type { ProcessEvent } from '../../hooks/process/event'

/** a measured share or difference with its spread and its sample; there is no number without both */
export interface Range { mean: number; lo: number; hi: number; tasks: number; runs: number }

/** the part of the harness a failure points to */
export type GapPart = 'tool' | 'check' | 'guard' | 'context' | 'model-limit' | 'unknown'
/** how the part is known: seen in logs only, or shown by a replay or by switching a part off */
export type GapBasis = 'observed' | 'replay' | 'switch-off'
export type FixStatus = 'proposed' | 'trial' | 'proven' | 'enforced' | 'rejected' | 'removed'
/** 0 the model works it out, 1 hint, 2 check that warns, 3 guard or tool, 4 workflow */
export type FixLevel = 0 | 1 | 2 | 3 | 4

export interface HarnessBaseline { label: string; finished: Range }

export interface HarnessRound {
  round: number
  at: number
  /** share of unseen tasks finished */
  finished: Range | null
  /** finished minus the baseline, on the same tasks */
  lift: Range | null
  tokensPerFinished: number | null
  repeatRate: number | null
  codeShare: number | null
  learningTokens: number | null
  fixIds: string[]
}

export interface HarnessFix {
  id: string
  title: string
  level: FixLevel
  status: FixStatus
  gap: GapPart
  addedRound: number | null
  removedRound: number | null
  predicted: string
  observed: { seen: Range | null; unseen: Range | null }
  code: string
  language: string
  /** null while the fix is not installed */
  undoCommand: string | null
  evidence: string[]
  story: { stage: 'seen' | 'understood' | 'built' | 'proven' | 'enforced' | 'rejected' | 'removed'; round: number; note: string }[]
}

export interface HarnessGap {
  id: string
  failure: string
  part: GapPart
  basis: GapBasis
  occurrences: number
  tasksHit: number
  /** only a replay or a switch-off can say this; null when the gap was only observed */
  tasksLost: number | null
  tokensSpent: number | null
  runs: string[]
  /** what could help, in the words of the gaps command; absent on older data */
  advice?: string
  /** the mistake's `kind|step signature|error kind`, the key a cause joins on; absent on older data */
  signature?: string
  /** every step behind it; set by the report, absent on older data */
  stepIds?: string[]
}

/** what the report knows about the harness; null always means "not measured" */
export interface HarnessData {
  source: 'sample' | 'recorded' | 'live'
  model: string
  harness: string
  baseline: HarnessBaseline | null
  byHand?: HarnessBaseline
  rounds: HarnessRound[]
  fixes: HarnessFix[]
  gaps: HarnessGap[]
  processBefore?: { events: ProcessEvent[] }
  processAfter?: { events: ProcessEvent[] }
}
