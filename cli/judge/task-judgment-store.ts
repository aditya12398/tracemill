import type { TaskKey, TaskVerdict } from './task-judge-input'

export interface TaskJudgment {
  session_id: string; task_id: string; judge_id: string; rubric_version: number
  verdict: TaskVerdict
  /** null only when unsure */
  evidence_step_id: string | null
  reason: string; tokens: number
  /** steps the task had when it was judged; with more, it went on and the answer is old */
  step_count: number
}

/** the judge's answers about whole tasks, from database version 11 on */
export interface TaskJudgmentStore {
  /** null also when the task went on after the answer, so it is asked again */
  get(task: TaskKey, judgeId: string, rubricVersion: number): TaskJudgment | null
  put(j: TaskJudgment): void
  /** whether this judge ever answered about a task, on any rubric */
  answered(judgeId: string): boolean
  /** few: how many of the marks have the rarer answer (done or not done); throws when the judge was never saved */
  recordTest(judgeId: string, rubricVersion: number, right: number, of: number, few: number): void
  /** sum of the tokens of these answers */
  tokensUsed(judgeId: string, rubricVersion: number): number
}
