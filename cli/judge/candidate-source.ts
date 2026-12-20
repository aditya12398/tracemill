import type { JudgeStep } from './judge-adapter'

export interface Candidate { step: JudgeStep; project: string; prompt_head: string; goal: string }
export interface CandidateSource {
  /** up to `count` real steps, not in `exclude`, spread over sessions */
  candidates(exclude: Set<string>, count: number): Candidate[]
}
