import type { JudgeStep } from './judge-adapter'

export type TaskVerdict = 'done' | 'not_done' | 'unsure'
export type TaskJudgeStep = Pick<JudgeStep, 'id' | 'tool' | 'cmd_head' | 'cmd_sub' | 'outcome' | 'files'>

export interface TaskKey { sessionId: string; taskId: string }

/** what a judge may know about one task; the ids stay on this machine */
export interface TaskJudgeInput extends TaskKey {
  /** the start of the user's request, as recorded */
  request: string
  taskType: string
  stepCount: number
  failedSteps: number
  /** the last test run of the task */
  tests: 'passed' | 'failed' | 'none'
  committed: boolean
  /** the last steps, oldest first; a judge names one by its place in this list, from 1 */
  steps: TaskJudgeStep[]
}

/** evidenceStepId: the listed step that shows it; null only when unsure */
export interface TaskJudgeResult { verdict: TaskVerdict; evidenceStepId: string | null; reason: string; tokens: number }
