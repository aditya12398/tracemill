import type { AxisId } from './axis-id'
import type { Trust } from './trust'

export interface AxisMeasureResult {
  axis: AxisId
  /** null when n is 0 */
  raw: number | null
  /** finished tasks that had a value */
  n: number
  trust: Trust
  /** 'step:<id>', at most 20 */
  evidenceRefs: string[]
  /** false means: leave this axis out */
  enough: boolean
  /** set when trust is 'ai-judged' */
  judgeId: string | null
  /** plain words why the axis has no value; set by a measure that knows the cause */
  missingReason?: string
}
