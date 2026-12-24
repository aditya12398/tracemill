import type { TaskMark } from './task-mark'

export type TaskCandidate = Pick<TaskMark, 'project' | 'harness' | 'input'>
export interface TaskCandidateSource {
  /** up to `count` ended tasks whose id (`<session>/<task>`) is not in `exclude` */
  candidates(exclude: Set<string>, count: number): TaskCandidate[]
  /** one task by its id; null when it is not there or not over */
  find(id: string): TaskCandidate | null
}
