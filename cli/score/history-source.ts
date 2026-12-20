import type { AxisId } from './axis-id'
import type { TaskMode } from './task-mode'

export interface HistorySource {
  /** all projects pooled */
  finishedTaskCount(mode?: TaskMode): number
  /** one value per finished task that has one; higher is better */
  perTaskValues(axis: AxisId, mode?: TaskMode): number[]
}
