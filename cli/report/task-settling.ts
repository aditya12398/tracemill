import type { JudgeTested } from '../judge/judge-standing'
import type { TaskVerdict } from '../judge/task-judge-input'

/** who decided whether a task was done: the user's own mark, the logs (tests, commits, corrections), a judge that passed its test, or nobody */
export type SettledBy = 'mark' | 'logs' | 'judge' | 'open'

/** a task on which the judge does not agree with the mark or the logs that decided it; it never changes the score */
export interface TaskDisagreement {
  /** `<session_id>/<task_id>` */
  taskId: string
  /** the start of the request, cleaned */
  request: string
  decidedBy: 'mark' | 'logs'
  decided: TaskVerdict
  judge: TaskVerdict
  /** the step the judge's answer rests on */
  evidenceStepId: string | null
}

/** Success, by who decided each task of the project; every count is a number of tasks */
export interface TaskSettling {
  counts: Record<SettledBy, number>
  /** every task in scope, by `<session_id>/<task_id>` */
  by: Record<string, SettledBy>
  disagreements: TaskDisagreement[]
  /** tasks with an answer of the judge in use */
  judged: number
  /** tasks the user marked done or not done, in all projects, and how many a full test needs */
  marked: { sure: number; needed: number }
  /** the judge's test on those tasks; null when it was never tested on the current rubric. low and high: the 95% range of the share right */
  test: { right: number; of: number; low: number; high: number } | null
  standing: JudgeTested
  /** the last task test of each kind of judge ever tested on the current rubric */
  tests?: Record<string, { right: number; of: number }>
  /** why the marks could not be read; the score then says so instead of counting as if there were none */
  marksError?: string
}
