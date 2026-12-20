import type { AxisId } from './axis-id'
import type { AxisMeasure } from './axis-measure'
import type { HistorySource } from './history-source'
import type { MeasureSource } from './measure-source'
import type { TaskMode } from './task-mode'

/** the per-task values of every finished task, for the own-history curve */
export class MeasuredHistorySource implements HistorySource {
  constructor(private readonly source: MeasureSource, private readonly measures: AxisMeasure[]) {}

  finishedTaskCount(mode?: TaskMode): number {
    return this.source.finishedTasks(mode).length
  }

  perTaskValues(axis: AxisId, mode?: TaskMode): number[] {
    const m = this.measures.find((x) => x.axis === axis)
    if (!m) return []
    const ctx = this.source.context()
    const out: number[] = []
    for (const t of this.source.finishedTasks(mode)) {
      const v = m.taskValue(t, ctx)
      if (v !== null && Number.isFinite(v)) out.push(v)
    }
    return out
  }
}
