import type { ProcessEvent } from '../../../../hooks/process/event'

/**
 * Client copy of the harness data shape agreed with the 1.0 data side (cli/harness/harness-data.ts on feature/1.0).
 * The report reads it as an optional `harness` property on ReportData; until that lands, only sample data exists.
 * Rules: null means "Not measured yet", never 0. Only basis 'replay' or 'switch-off' may claim a cause.
 * Lift stays apart from the other measures; there is no blended harness score.
 */
export interface HarnessRange {
  mean: number
  lo: number
  hi: number
  tasks: number
  runs: number
}

export type HarnessGapPart = 'tool' | 'check' | 'guard' | 'context' | 'model-limit' | 'unknown'
export type HarnessGapBasis = 'observed' | 'replay' | 'switch-off'
export type HarnessFixStatus = 'proposed' | 'trial' | 'proven' | 'enforced' | 'rejected' | 'removed'
export type HarnessStoryStage = 'seen' | 'understood' | 'built' | 'proven' | 'enforced' | 'rejected' | 'removed'

export interface HarnessRound {
  round: number
  at: number
  /** share 0..1 of unseen tasks finished */
  finished: HarnessRange | null
  /** finished minus baseline, in share points 0..1 */
  lift: HarnessRange | null
  tokensPerFinished: number | null
  repeatRate: number | null
  codeShare: number | null
  learningTokens: number | null
  fixIds: string[]
}

export interface HarnessFix {
  id: string
  title: string
  level: 0 | 1 | 2 | 3 | 4
  status: HarnessFixStatus
  gap: HarnessGapPart
  addedRound: number | null
  removedRound: number | null
  predicted: string
  observed: { seen: HarnessRange | null; unseen: HarnessRange | null }
  code: string
  language: string
  undoCommand: string | null
  evidence: string[]
  story: Array<{ stage: HarnessStoryStage; round: number; note: string }>
}

export interface HarnessGap {
  id: string
  failure: string
  part: HarnessGapPart
  basis: HarnessGapBasis
  occurrences: number
  tasksHit: number
  /** set only when basis is 'replay' or 'switch-off' */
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

export interface HarnessData {
  source: 'sample' | 'recorded' | 'live'
  model: string
  harness: string
  baseline: { label: string; finished: HarnessRange } | null
  byHand?: { label: string; finished: HarnessRange } | null
  rounds: HarnessRound[]
  fixes: HarnessFix[]
  gaps: HarnessGap[]
  processBefore?: { events: ProcessEvent[] }
  processAfter?: { events: ProcessEvent[] }
}
