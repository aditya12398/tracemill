import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { BudgetedJudgeRunner } from './budgeted-judge-runner'
import type { JudgeAdapter } from './judge-adapter'
import { JudgeChooser } from './judge-chooser'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { SqliteJudgeStore } from './sqlite-judge-store'

/** set on every process the judge starts, so a report built inside one never judges again */
export const JUDGE_ENV_FLAG = 'TRACEMILL_JUDGE'
/** a report may be built by a session hook: stop starting new calls after this; the cache fills up over later builds */
const TIME_LIMIT_MS = 20000

export interface ReportJudgeOutcome {
  judgeId: string | null
  kind: JudgeAdapter['kind'] | null
  name: string | null
  tokensUsed: number
  answers: { yes: number; no: number; unsure: number }
  notice: string | null
}

export interface ReportJudging {
  run(dbPath: string, caseName: string, settings: JudgeSettings): Promise<ReportJudgeOutcome>
}

export interface ReportJudgeDeps {
  env?: Record<string, string | undefined>
  chooser?: Pick<JudgeChooser, 'choose'>
  openStore?: (dbPath: string) => SqliteJudgeStore
  now?: () => number
}

/** runs the AI check for one report build */
export class ReportJudge implements ReportJudging {
  constructor(private readonly deps: ReportJudgeDeps = {}) {}

  async run(dbPath: string, caseName: string, settings: JudgeSettings): Promise<ReportJudgeOutcome> {
    const env = this.deps.env ?? process.env
    const off = (notice: string | null): ReportJudgeOutcome => ({ judgeId: null, kind: null, name: null, tokensUsed: 0, answers: { yes: 0, no: 0, unsure: 0 }, notice })
    if (env[JUDGE_ENV_FLAG] !== undefined) return off(null)
    try {
      const choice = await (this.deps.chooser ?? new JudgeChooser()).choose(settings)
      const judge = choice.judge
      if (judge === null) return off(`AI check is off: ${choice.reason}. The rest of the report is unchanged.`)
      const store = this.deps.openStore?.(dbPath) ?? ReportJudge.open(dbPath)
      try {
        const now = this.deps.now ?? Date.now
        const end = now() + TIME_LIMIT_MS
        const runner = new BudgetedJudgeRunner(judge, store, settings.budgetTokens, undefined, () => now() >= end)
        const report = await runner.run(new ProjectJudgeJobs(dbPath).jobs(caseName))
        const answers = { yes: 0, no: 0, unsure: 0 }
        for (const v of report.results.values()) answers[v.verdict]++
        return { judgeId: judge.id, kind: judge.kind, name: judge.name, tokensUsed: report.tokensUsed, answers, notice: report.notice }
      } finally {
        store.close()
      }
    } catch (e) {
      return off(`AI check is off: ${e instanceof Error ? e.message : String(e)}. The rest of the report is unchanged.`)
    }
  }

  private static open(dbPath: string): SqliteJudgeStore {
    const store = new SqliteJudgeStore()
    store.open(dbPath)
    return store
  }
}
