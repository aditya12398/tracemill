import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import type { JudgeAdapter } from './judge-adapter'
import { JudgeChooser } from './judge-chooser'
import { JudgeRubric } from './judge-rubric'
import { JudgeStanding, type JudgeTested } from './judge-standing'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { SqliteJudgeStore } from './sqlite-judge-store'

/** set on every process the judge starts, so a report built inside one never judges again */
export const JUDGE_ENV_FLAG = 'TRACEMILL_JUDGE'

export interface ReportJudgeOutcome {
  judgeId: string | null
  kind: JudgeAdapter['kind'] | null
  name: string | null
  tokensUsed: number
  answers: { yes: number; no: number; unsure: number }
  notice: string | null
  /** what the user answered when asked to turn the check on */
  consent?: JudgeConsentAnswer
  /** the judge's test on the current rubric */
  tested: JudgeTested
}

export type JudgeConsentAnswer = 'not-asked' | 'yes' | 'no'

export interface ReportJudging {
  run(dbPath: string, caseName: string, settings: JudgeSettings): Promise<ReportJudgeOutcome>
}

export interface ReportJudgeDeps {
  env?: Record<string, string | undefined>
  chooser?: Pick<JudgeChooser, 'choose'>
  openStore?: (dbPath: string) => SqliteJudgeStore
  /** starts the judge for this project in the background; absent in tests */
  start?: (caseName: string) => void
}

/** what the report reads of the AI check: the cached answers. Judging itself runs in the background so a build never waits for it. */
export class ReportJudge implements ReportJudging {
  constructor(private readonly deps: ReportJudgeDeps = {}) {}

  async run(dbPath: string, caseName: string, settings: JudgeSettings): Promise<ReportJudgeOutcome> {
    const env = this.deps.env ?? process.env
    const consent: JudgeConsentAnswer = settings.kind === null ? 'not-asked' : settings.kind === 'off' ? 'no' : 'yes'
    const off = (notice: string | null): ReportJudgeOutcome => ({ judgeId: null, kind: null, name: null, tokensUsed: 0, answers: { yes: 0, no: 0, unsure: 0 }, notice, consent, tested: 'untested' })
    if (env[JUDGE_ENV_FLAG] !== undefined) return off(null)
    try {
      const choice = await (this.deps.chooser ?? new JudgeChooser()).choose(settings)
      const judge = choice.judge
      if (judge === null) return off(`AI check is off: ${choice.reason}. The rest of the report is unchanged.`)
      const store = this.deps.openStore?.(dbPath) ?? ReportJudge.open(dbPath)
      const answers = { yes: 0, no: 0, unsure: 0 }
      let pending = 0
      let tested: JudgeTested = 'untested'
      try {
        tested = JudgeStanding.of(store.judgeRow(judge.id))
        for (const job of new ProjectJudgeJobs(dbPath).jobs(caseName)) {
          const hit = store.getJudgment(job.step.id, judge.id, JudgeRubric.VERSION)
          if (hit === null) pending++
          else answers[hit.verdict]++
        }
      } finally {
        store.close()
      }
      if (pending > 0) this.deps.start?.(caseName)
      const notice = pending > 0
        ? `AI check is working in the background on ${pending} more steps. The next report includes them.`
        : null
      return { judgeId: judge.id, kind: judge.kind, name: judge.name, tokensUsed: 0, answers, notice, consent, tested }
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
