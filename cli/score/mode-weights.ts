import type { AxisId } from './axis-id'
import type { TaskMode } from './task-mode'

export interface ModeWeights {
  weights(mode: TaskMode): Record<AxisId, number>
}
