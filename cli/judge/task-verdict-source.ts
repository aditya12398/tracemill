import type { JudgeTested } from './judge-standing'
import type { TaskVerdict } from './task-judge-input'

/** what is known about whether one task was done, from the user and from the judge, not merged */
export interface TaskVerdictFacts {
  /** the user's own mark; null when the task is not marked */
  mark: TaskVerdict | null
  /** the chosen judge's answer; null when it has none */
  judge: TaskVerdict | null
  /** the chosen judge's test on the tasks the user marked; only 'passed' earns trust */
  judgeStanding: JudgeTested
  /** the step the judge's answer rests on; null when it has no sure answer */
  evidenceStepId: string | null
}

export interface TaskVerdictSource {
  /** taskId is task.id (`<session_id>/<task_id>`) */
  verdictFor(taskId: string): TaskVerdictFacts
}
