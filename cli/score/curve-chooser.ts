import { AXIS_IDS, type AxisId } from './axis-id'
import { DefaultCurve } from './default-curve'
import type { HistorySource } from './history-source'
import { OwnHistoryCurve } from './own-history-curve'
import type { ReferenceCurve } from './reference-curve'
import { MIN_FINISHED_TASKS } from './score-limits'
import type { TaskMode } from './task-mode'

export class CurveChooser {
  /** the curve for the grade: always the shipped default, so the grade does not bend toward the user's own past */
  static choose(history: HistorySource): { curve: ReferenceCurve; earlyEstimate: boolean; finishedTotal: number } {
    const finishedTotal = history.finishedTaskCount()
    return { curve: new DefaultCurve(), earlyEstimate: finishedTotal < MIN_FINISHED_TASKS, finishedTotal }
  }

  /** the user's own curve for "vs your usual": the mode's curve with 20 tasks, else all; null under 20 finished tasks */
  static usual(history: HistorySource, mode: TaskMode): ReferenceCurve | null {
    const finishedTotal = history.finishedTaskCount()
    if (finishedTotal < MIN_FINISHED_TASKS) return null
    const modeCount = history.finishedTaskCount(mode)
    if (modeCount >= MIN_FINISHED_TASKS) return new OwnHistoryCurve(mode, CurveChooser.samples(history, mode), modeCount)
    return new OwnHistoryCurve('all', CurveChooser.samples(history), finishedTotal)
  }

  private static samples(history: HistorySource, mode?: TaskMode): Record<AxisId, number[]> {
    const out = {} as Record<AxisId, number[]>
    for (const axis of AXIS_IDS) out[axis] = history.perTaskValues(axis, mode)
    return out
  }
}
