import type { AxisId } from './axis-id'
import type { AxisMeasureResult } from './axis-measure-result'
import type { MeasureContext } from './measure-context'
import type { TaskFacts } from './task-facts'

export interface AxisMeasure {
  readonly axis: AxisId
  /** higher is better; null = no value for this task */
  taskValue(task: TaskFacts, ctx: MeasureContext): number | null
  measure(tasks: TaskFacts[], ctx: MeasureContext): AxisMeasureResult
}
