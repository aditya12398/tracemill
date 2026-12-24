import type { TaskKey, TaskVerdict } from './task-judge-input'

export interface TaskJudgment {
  session_id: string; task_id: string; judge_id: string; rubric_version: number
  verdict: TaskVerdict
  /** null only when unsure */
  evidence_step_id: string | null
  reason: string; tokens: number
}

/** the AI check's answers about whole tasks, from database version 11 on */
export interface TaskJudgmentStore {
  get(task: TaskKey, judgeId: string, rubricVersion: number): TaskJudgment | null
  put(j: TaskJudgment): void
  /** throws when the judge was never saved */
  recordTest(judgeId: string, rubricVersion: number, right: number, of: number): void
  /** sum of the tokens of these answers */
  tokensUsed(judgeId: string, rubricVersion: number): number
}
