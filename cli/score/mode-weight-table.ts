import { AXIS_IDS, type AxisId } from './axis-id'
import type { ModeWeights } from './mode-weights'
import type { TaskMode } from './task-mode'

/** order: success, reliability, focus, efficiency, autonomy, quality; each row sums to 100 */
const TABLE: Record<TaskMode, number[]> = {
  build: [20, 10, 15, 15, 10, 30],
  fix: [30, 10, 25, 10, 5, 20],
  research: [25, 10, 20, 25, 20, 0],
  ops: [30, 30, 10, 10, 10, 10],
}

export class ModeWeightTable implements ModeWeights {
  weights(mode: TaskMode): Record<AxisId, number> {
    const out = {} as Record<AxisId, number>
    AXIS_IDS.forEach((a, i) => { out[a] = TABLE[mode][i] })
    return out
  }

  /** drops the given axes and scales the rest to 100; null when nothing is left */
  effective(mode: TaskMode, dropped: AxisId[]): Record<AxisId, number> | null {
    const base = this.weights(mode)
    let sum = 0
    for (const a of AXIS_IDS) if (!dropped.includes(a)) sum += base[a]
    if (sum <= 0) return null
    const out = {} as Record<AxisId, number>
    for (const a of AXIS_IDS) out[a] = dropped.includes(a) ? 0 : (base[a] * 100) / sum
    return out
  }
}
