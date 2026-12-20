import type { MeasureContext } from './measure-context'
import type { Scope } from './scope'
import type { TaskFacts } from './task-facts'
import type { TaskMode } from './task-mode'

export interface MeasureSource {
  /** all tasks of the scope, with evidence */
  tasksInScope(scope: Scope): TaskFacts[]
  /** all projects pooled, evidence arrays empty */
  finishedTasks(mode?: TaskMode): TaskFacts[]
  context(): MeasureContext
}
