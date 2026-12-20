import { AXIS_IDS, type AxisId } from './axis-id'
import { DefaultCurve } from './default-curve'
import type { HistorySource } from './history-source'
import { OwnHistoryCurve } from './own-history-curve'
import type { ReferenceCurve } from './reference-curve'
import { MIN_FINISHED_TASKS } from './score-limits'
import type { TaskMode } from './task-mode'

export class CurveChooser {
  static choose(history: HistorySource, mode: TaskMode): { curve: ReferenceCurve; earlyEstimate: boolean; finishedTotal: number } {
    const finishedTotal = history.finishedTaskCount()
    if (finishedTotal < MIN_FINISHED_TASKS) return { curve: new DefaultCurve(), earlyEstimate: true, finishedTotal }
    const modeCount = history.finishedTaskCount(mode)
    if (modeCount >= MIN_FINISHED_TASKS) {
      return { curve: new OwnHistoryCurve(mode, CurveChooser.samples(history, mode), modeCount), earlyEstimate: false, finishedTotal }
    }
    return { curve: new OwnHistoryCurve('all', CurveChooser.samples(history), finishedTotal), earlyEstimate: false, finishedTotal }
  }

  private static samples(history: HistorySource, mode?: TaskMode): Record<AxisId, number[]> {
    const out = {} as Record<AxisId, number[]>
    for (const axis of AXIS_IDS) out[axis] = history.perTaskValues(axis, mode)
    return out
  }
}
