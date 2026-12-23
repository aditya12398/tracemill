import type { JudgeResult, JudgeStep } from './judge-adapter'

/** harness: which tool recorded the step; read by the privacy gate only, never sent to the judge */
export interface JudgeJob { step: JudgeStep; goal: string; harness?: string }
export interface JudgeRunReport {
  /** step id -> result, only for steps judged or found in the cache */
  results: Map<string, JudgeResult>
  judged: number
  cached: number
  skipped: number
  tokensUsed: number
  budget: number
  stopped: 'none' | 'budget' | 'time' | 'unavailable'
  /** plain text for the report and the terminal; null when nothing to say */
  notice: string | null
}
export interface JudgeRunner { run(jobs: JudgeJob[]): Promise<JudgeRunReport> }
