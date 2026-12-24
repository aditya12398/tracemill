import type { TaskJudgeInput, TaskKey, TaskVerdict } from './task-judge-input'

/** the user's own answer about one task; the input is kept as it was shown, so the mark stands alone */
export interface TaskMark {
  project: string
  /** which tool recorded the task, for the privacy gate; '' when not known */
  harness: string
  input: TaskJudgeInput
  mark: TaskVerdict
  /** epoch ms */
  marked_at: number
}

/** sure marks (done or not done) a full test needs */
export const TASK_MARK_TARGET = 30

/** `<session>/<task>`, the id of the task's row in the database */
export const taskIdOf = (t: TaskKey): string => `${t.sessionId}/${t.taskId}`
