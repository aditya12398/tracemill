import type { AxisId } from './axis-id'
import type { ScoreResult } from './score-result'
import type { Scope } from './scope'
import type { TaskMode } from './task-mode'

export interface CurveAnchorRow {
  axis: AxisId
  mode: TaskMode | 'all'
  p10: number
  p50: number
  p90: number
  n: number
}

export interface ScoreStore {
  open(path: string): void
  close(): void
  save(result: ScoreResult): void
  /** latest by computedAt */
  find(scope: Scope, mode: TaskMode): ScoreResult | null
  saveCurve(version: string, rows: CurveAnchorRow[]): void
  curveRows(version: string): CurveAnchorRow[]
}
