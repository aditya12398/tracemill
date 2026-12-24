import type { AxisMeasureResult } from './axis-measure-result'
import { BaseMeasure } from './base-measure'
import type { MeasureContext } from './measure-context'
import type { SettledTasks } from './settled-tasks'
import type { TaskFacts } from './task-facts'
import { TaskSettler, type Settlement } from './task-settler'
import type { Trust } from './trust'

/**
 * 1 when the task was done, 0 when it was not, left out when nobody could decide.
 * The user's mark decides first, then the logs, then a judge that passed its test (see TaskSettler).
 */
export class SuccessMeasure extends BaseMeasure {
  readonly axis = 'success' as const

  constructor(private readonly settler: TaskSettler = TaskSettler.logsOnly()) {
    super()
  }

  /** what the logs say: 1 when the task ended in a commit nobody corrected, or on passing tests in a project with no commits recorded; 0 when it was corrected, failing or ended unverified after a verified try; null when the work never had a result to check (a question, research, still going) */
  static logs(task: TaskFacts): number | null {
    if (task.resultsRecorded === false) return null
    if (task.commitsRecorded === false && (task.outcome === 'none' || task.outcome === 'passed')) return task.finalTests === 'pass' ? 1 : null
    if (task.outcome === 'none' && task.verified === false) return null
    return task.outcome === 'committed' ? 1 : 0
  }

  settle(task: TaskFacts): Settlement {
    return this.settler.settle(task.taskId, SuccessMeasure.logs(task))
  }

  taskValue(task: TaskFacts): number | null {
    return this.settle(task).value
  }

  measure(tasks: TaskFacts[], ctx: MeasureContext): AxisMeasureResult {
    const result = super.measure(tasks, ctx)
    return this.settler.asksOthers ? { ...result, settled: this.settledTasks(tasks) } : result
  }

  protected missingReasonFor(tasks: TaskFacts[]): string | undefined {
    if (this.settler.marksError !== null) return `Your own marks on tasks could not be read, so success is left out instead of being counted without them: ${this.settler.marksError}`
    const finished = tasks.filter((t) => t.finished)
    if (finished.length === 0 || !finished.every((t) => t.resultsRecorded === false && this.taskValue(t) === null)) return undefined
    return 'No commits or test results were recorded for this project, so success cannot be measured.'
  }

  /** 'counted' with a judge id: counted, and a judge decided some of the tasks */
  protected trustFor(tasks: TaskFacts[]): { trust: Trust; judgeId: string | null } {
    const judged = tasks.filter((t) => this.settle(t).by === 'judge').length
    if (judged === 0) return { trust: 'counted', judgeId: null }
    return { trust: judged === tasks.length ? 'ai-judged' : 'counted', judgeId: this.settler.judgeId }
  }

  protected evidenceOf(task: TaskFacts): string[] {
    const s = this.settle(task)
    if (s.by === 'judge') return [s.evidenceStepId ?? task.lastStepId]
    return s.value === 1 ? [] : [task.lastStepId]
  }

  private settledTasks(tasks: TaskFacts[]): SettledTasks {
    const out: SettledTasks = { counts: { mark: 0, logs: 0, judge: 0, open: 0 }, disagreements: [] }
    for (const task of tasks) {
      if (!task.finished) continue
      const s = this.settle(task)
      out.counts[s.by]++
      if (s.disagreement !== null) out.disagreements.push(task.taskId)
    }
    return out
  }
}
