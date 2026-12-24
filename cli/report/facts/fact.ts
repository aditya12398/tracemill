/** What a share or count is measured against. Every sentence names its base, so two bases never read the same. */
export type FactBase =
  | 'allTasks'
  | 'finishedTasks'
  | 'scoredTasks'
  | 'sessions'
  | 'toolCalls'
  | 'testRuns'
  | 'agentStepTime'
  | 'allTime'
  | 'outputTokens'
  | 'findings'
  | 'checkedSteps'

export type FactUnit = 'count' | 'percent' | 'tokens'

export type FactId =
  | 'tasks.all'
  | 'tasks.finished'
  | 'tasks.scored'
  | 'tasks.committed'
  | 'sessions.all'
  | 'calls.total'
  | 'calls.failed'
  | 'calls.failedPct'
  | 'tokens.output'
  | 'time.loopShare'
  | 'time.testsShare'
  | 'time.thinkingShare'
  | 'time.waitingShare'
  | 'tests.runs'
  | 'tests.failed'
  | 'tests.failedPct'
  | 'findings.total'
  | 'judge.checked'
  | 'settled.mark'
  | 'settled.logs'
  | 'settled.judge'
  | 'settled.open'
  | 'settled.disagreements'

/** One figure of the report. `value` null means not measured, never 0. `n` is the size of what it was measured on. */
export interface Fact {
  id: FactId
  value: number | null
  unit: FactUnit
  base: FactBase
  n: number
  rule: string
  template: string
}

/** What a set of facts was built from; the same stamp means the same facts. */
export interface FactStampData {
  eventsHash: string
  eventCount: number
  versions: { rules: number; rubric: number; schema: number; tool: string }
  /** the report's date: an input, never the clock at render time */
  reportDate: number
}

export interface FactSet {
  schema: 'tracemill.facts'
  version: number
  stamp: FactStampData | null
  facts: Fact[]
}
