import type { TaskMark } from './task-mark'

export interface TaskMarkStore {
  /** in the order they were first marked; [] when the file is missing; throws when it is not valid */
  load(): Promise<TaskMark[]>
  /** saves the mark, in place of an earlier one for the same task */
  set(mark: TaskMark): Promise<void>
}
