import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { BudgetedJudgeRunner } from './budgeted-judge-runner'
import { BudgetedTaskRunner, type TaskRunReport } from './budgeted-task-runner'
import type { JudgeAdapter } from './judge-adapter'
import { JudgeChooser } from './judge-chooser'
import { JudgeGate } from './judge-gate'
import { JudgeLock } from './judge-lock'
import type { JudgeRunReport } from './judge-runner'
import { JudgeUnavailable } from './judge-unavailable'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { ProjectTaskJobs } from './project-task-jobs'
import { SqliteJudgeStore } from './sqlite-judge-store'

/** report: the steps; tasks: null when the database is from before version 11; held: steps the privacy gate kept back, by harness; heldTasks: the same for tasks */
export type BackgroundResult = { ran: false; why: string }
  | { ran: true; report: JudgeRunReport; tasks: TaskRunReport | null; held: number; heldBy: Record<string, number>; heldTasks: number }

/** judges every ended task of a project, then every step, that has no cached answer, in one token budget and with no time limit; one run per project at a time */
export class BackgroundJudge {
  constructor(private readonly deps: { chooser?: Pick<JudgeChooser, 'choose'>; lock: JudgeLock; openStore?: (dbPath: string) => SqliteJudgeStore }) {}

  async run(dbPath: string, caseName: string, settings: JudgeSettings): Promise<BackgroundResult> {
    if (!this.deps.lock.acquire()) return { ran: false, why: 'another judge run is already working on this project' }
    try {
      const choice = await (this.deps.chooser ?? new JudgeChooser()).choose(settings)
      if (choice.judge === null) return { ran: false, why: choice.reason }
      const store = this.deps.openStore?.(dbPath) ?? BackgroundJudge.open(dbPath)
      try {
        const gate = JudgeGate.split(new ProjectJudgeJobs(dbPath).jobs(caseName), settings)
        const { tasks, held: heldTasks } = await BackgroundJudge.tasks(dbPath, caseName, choice.judge, store, settings)
        // a judge that could not be reached for a task is not called again for the steps
        const judge = tasks?.unreachable ? BackgroundJudge.gone(choice.judge, tasks.unavailable) : choice.judge
        const report = await new BudgetedJudgeRunner(judge, store, settings.budgetTokens, undefined, undefined, tasks?.tokensUsed ?? 0).run(gate.send)
        return { ran: true, report, tasks, held: gate.held.length, heldBy: gate.heldBy, heldTasks }
      } finally {
        store.close()
      }
    } finally {
      this.deps.lock.release()
    }
  }

  private static async tasks(dbPath: string, caseName: string, judge: JudgeAdapter, store: SqliteJudgeStore, settings: JudgeSettings): Promise<{ tasks: TaskRunReport | null; held: number }> {
    if (!store.tasks) return { tasks: null, held: 0 }
    const jobs = new ProjectTaskJobs(dbPath)
    const gate = JudgeGate.split(jobs.refs(caseName), settings)
    return { tasks: await new BudgetedTaskRunner(judge, store.tasks, settings.budgetTokens, (t) => jobs.input(t)).run(gate.send), held: gate.held.length }
  }

  /** the same judge, answering at once that it cannot be reached */
  private static gone(judge: JudgeAdapter, why: string): JudgeAdapter {
    const refuse = async (): Promise<never> => { throw new JudgeUnavailable(why) }
    return { id: judge.id, kind: judge.kind, name: judge.name, licence: judge.licence, runsWhere: judge.runsWhere, judge: refuse, judgeTask: refuse }
  }

  private static open(dbPath: string): SqliteJudgeStore {
    const store = new SqliteJudgeStore()
    store.open(dbPath)
    return store
  }
}
