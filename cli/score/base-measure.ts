import type { AxisId } from './axis-id'
import type { AxisMeasure } from './axis-measure'
import type { AxisMeasureResult } from './axis-measure-result'
import type { MeasureContext } from './measure-context'
import type { TaskFacts } from './task-facts'
import type { Trust } from './trust'

const MAX_EVIDENCE = 20

/** the shared part of every measure: finished tasks only, each task weighs the same */
export abstract class BaseMeasure implements AxisMeasure {
  abstract readonly axis: AxisId
  abstract taskValue(task: TaskFacts, ctx: MeasureContext): number | null
  /** step ids that explain this task's value */
  protected abstract evidenceOf(task: TaskFacts): string[]
  /** why the axis has no value, when the measure knows; undefined by default */
  protected missingReasonFor(_tasks: TaskFacts[]): string | undefined {
    return undefined
  }
  /** trust word and judge id for the finished tasks that had a value */
  protected trustFor(_tasks: TaskFacts[], _ctx: MeasureContext): { trust: Trust; judgeId: string | null } {
    return { trust: 'counted', judgeId: null }
  }

  measure(tasks: TaskFacts[], ctx: MeasureContext): AxisMeasureResult {
    const valued: { task: TaskFacts; value: number }[] = []
    for (const task of tasks) {
      if (!task.finished) continue
      const value = this.safeValue(task, ctx)
      if (value !== null) valued.push({ task, value })
    }
    const n = valued.length
    const { trust, judgeId } = this.trustFor(valued.map((v) => v.task), ctx)
    const missingReason = this.missingReasonFor(tasks)
    const why = missingReason === undefined ? {} : { missingReason }
    if (n === 0) return { axis: this.axis, raw: null, n: 0, trust, evidenceRefs: [], enough: false, judgeId, ...why }
    const raw = valued.reduce((s, v) => s + v.value, 0) / n
    const refs = new Set<string>()
    for (const { task } of [...valued].sort((a, b) => a.value - b.value)) {
      for (const id of this.evidenceOf(task)) {
        if (id !== '') refs.add(`step:${id}`)
        if (refs.size >= MAX_EVIDENCE) break
      }
      if (refs.size >= MAX_EVIDENCE) break
    }
    return { axis: this.axis, raw, n, trust, evidenceRefs: [...refs], enough: true, judgeId, ...why }
  }

  /** a NaN or infinite value is no value */
  protected safeValue(task: TaskFacts, ctx: MeasureContext): number | null {
    const v = this.taskValue(task, ctx)
    return v !== null && Number.isFinite(v) ? v : null
  }

  protected static count(x: number): number {
    return Number.isFinite(x) ? Math.max(0, x) : 0
  }
}
