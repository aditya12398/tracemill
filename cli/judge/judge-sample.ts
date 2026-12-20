import type { JudgeStep, JudgeVerdict } from './judge-adapter'

export interface JudgeSample {
  id: string                 // step id
  project: string            // project title (the step's case name)
  prompt_head: string        // task prompt head, '' when unknown (at most 200 characters)
  stage: string
  goal: string               // what the judge is asked about (at most 200 characters)
  step: JudgeStep            // the step as it was (cleaned text), so the sample stands alone
  expected: JudgeVerdict     // the user's mark
  marked_at: number          // epoch ms
}
export const SAMPLE_TARGET = 30
