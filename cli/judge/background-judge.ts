import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { BudgetedJudgeRunner } from './budgeted-judge-runner'
import { JudgeChooser } from './judge-chooser'
import { JudgeGate } from './judge-gate'
import { JudgeLock } from './judge-lock'
import type { JudgeRunReport } from './judge-runner'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { SqliteJudgeStore } from './sqlite-judge-store'

/** held: steps the privacy gate kept back, by harness */
export type BackgroundResult = { ran: false; why: string } | { ran: true; report: JudgeRunReport; held: number; heldBy: Record<string, number> }

/** judges every step of a project that has no cached answer, with no time limit; one run per project at a time */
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
        const report = await new BudgetedJudgeRunner(choice.judge, store, settings.budgetTokens).run(gate.send)
        return { ran: true, report, held: gate.held.length, heldBy: gate.heldBy }
      } finally {
        store.close()
      }
    } finally {
      this.deps.lock.release()
    }
  }

  private static open(dbPath: string): SqliteJudgeStore {
    const store = new SqliteJudgeStore()
    store.open(dbPath)
    return store
  }
}
