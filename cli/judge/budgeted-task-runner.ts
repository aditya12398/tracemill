import { BudgetedLoop, type LoopCounts } from './budgeted-loop'
import type { JudgeAdapter } from './judge-adapter'
import type { TaskJudgeInput, TaskKey } from './task-judge-input'
import type { TaskJudgmentStore } from './task-judgment-store'
import { TaskRubric } from './task-rubric'

export interface TaskRunReport extends LoopCounts {
  /** plain text for the terminal; null when nothing to say */
  notice: string | null
}

/** Asks about each task it is given once, in the order given, within the token budget. */
export class BudgetedTaskRunner {
  constructor(
    private readonly judge: JudgeAdapter, private readonly store: TaskJudgmentStore, private readonly budgetTokens: number,
    /** reads what the judge is shown; called only for a task without an answer */
    private readonly inputOf: (task: TaskKey) => TaskJudgeInput,
  ) {}

  async run(tasks: TaskKey[]): Promise<TaskRunReport> {
    const version = TaskRubric.VERSION
    const counts = await new BudgetedLoop(this.budgetTokens).run(
      tasks,
      (t) => this.store.get(t, this.judge.id, version) !== null,
      async (t) => {
        const input = this.inputOf(t)
        const r = await this.judge.judgeTask(input)
        this.store.put({
          session_id: t.sessionId, task_id: t.taskId, judge_id: this.judge.id, rubric_version: version,
          verdict: r.verdict, evidence_step_id: r.evidenceStepId, reason: r.reason, tokens: r.tokens, step_count: input.stepCount,
        })
        return r.tokens
      },
    )
    return { ...counts, notice: this.notice(counts) }
  }

  private notice(c: LoopCounts): string | null {
    const left = `${c.skipped} ${c.skipped === 1 ? 'task was' : 'tasks were'} not judged`
    if (c.stopped === 'unavailable') return `${left}: ${c.unavailable}.`
    if (c.stopped === 'budget') return `${left}: this run's budget of ${this.budgetTokens} tokens is used up. The next run goes on from there.`
    return null
  }
}
