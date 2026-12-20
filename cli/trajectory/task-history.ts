import type { TaskMode } from './task-mode'
import type { TaskRow } from './task-row'

export interface TaskFilter { mode?: TaskMode; typeTag?: string; sinceTs?: number; caseName?: string }

/** A finished task with its project title: the input of the reference curve. */
export interface FinishedTask extends Omit<TaskRow, 'finished' | 'prompt_head' | 'type_reason'> { project: string }

export interface TaskHistory {
  /** every task with finished = 1, across all projects, started ascending then id */
  finishedTasks(filter?: TaskFilter): FinishedTask[]
  countFinished(filter?: TaskFilter): number
}
