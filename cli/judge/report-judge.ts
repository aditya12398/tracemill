import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import type { JudgeAdapter } from './judge-adapter'
import { JudgeChooser } from './judge-chooser'
import { JudgeGate } from './judge-gate'
import { JudgeRubric } from './judge-rubric'
import { JudgeStanding, type JudgeTested } from './judge-standing'
import { ProjectJudgeJobs } from './project-judge-jobs'
import { ProjectTaskJobs } from './project-task-jobs'
import { SqliteJudgeStore } from './sqlite-judge-store'
import { TaskRubric } from './task-rubric'

/** set on every process the judge starts, so a report built inside one never judges again */
export const JUDGE_ENV_FLAG = 'TRACEMILL_JUDGE'

export interface ReportJudgeOutcome {
  judgeId: string | null
  kind: JudgeAdapter['kind'] | null
  name: string | null
  tokensUsed: number
  answers: { yes: number; no: number; unsure: number }
  notice: string | null
  /** steps without an answer that the privacy gate keeps back: they would go to a company other than the one whose agent recorded them; not checked, never counted as 0 */
  held?: number
  /** what the user answered when asked to turn the check on */
  consent?: JudgeConsentAnswer
  /** the judge's test on the current rubric */
  tested: JudgeTested
  /** right answers in the judge's test on the current rubric; null when not tested on it */
  testedRight?: number | null
  testedOf?: number | null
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

/** what the report reads of the judge: the cached answers. Judging itself runs in the background so a build never waits for it. */
export class ReportJudge implements ReportJudging {
  /** said on the report that sends whole tasks to a judge for the first time: a yes from before covered the same kinds of data, but spoke of steps only */
  static readonly WHOLE_TASKS = 'The judge now also checks each finished task as a whole, not only its steps. To turn the judge off: tracemill config judge off.'

  constructor(private readonly deps: ReportJudgeDeps = {}) {}

  async run(dbPath: string, caseName: string, settings: JudgeSettings): Promise<ReportJudgeOutcome> {
    const env = this.deps.env ?? process.env
    const consent: JudgeConsentAnswer = settings.kind === null ? 'not-asked' : settings.kind === 'off' ? 'no' : 'yes'
    const off = (notice: string | null): ReportJudgeOutcome => ({ judgeId: null, kind: null, name: null, tokensUsed: 0, answers: { yes: 0, no: 0, unsure: 0 }, notice, consent, tested: 'untested' })
    if (env[JUDGE_ENV_FLAG] !== undefined) return off(null)
    try {
      const choice = await (this.deps.chooser ?? new JudgeChooser()).choose(settings)
      const judge = choice.judge
      if (judge === null) return off(`The judge is off: ${choice.reason}. The rest of the report is unchanged.`)
      const store = this.deps.openStore?.(dbPath) ?? ReportJudge.open(dbPath)
      const answers = { yes: 0, no: 0, unsure: 0 }
      let pending = 0
      let pendingTasks = 0
      let firstTasks = false
      let held = 0
      let tested: JudgeTested = 'untested'
      let testedRight: number | null = null
      let testedOf: number | null = null
      let tokensUsed = 0
      try {
        const row = store.judgeRow(judge.id)
        tested = JudgeStanding.of(row)
        if (row !== null && row.rubric_version === JudgeRubric.VERSION) {
          testedRight = row.tested_right
          testedOf = row.tested_of
        }
        tokensUsed = store.tokensUsed?.(judge.id, JudgeRubric.VERSION) ?? 0
        const gate = JudgeGate.split(new ProjectJudgeJobs(dbPath).jobs(caseName), settings)
        const heldIds = new Set(gate.held.map((j) => j.step.id))
        for (const job of [...gate.send, ...gate.held]) {
          const hit = store.getJudgment(job.step.id, judge.id, JudgeRubric.VERSION)
          // an answer given before is kept; a held step without one is never sent from here
          if (hit !== null) answers[hit.verdict]++
          else if (heldIds.has(job.step.id)) held++
          else pending++
        }
        const tasks = store.tasks
        if (tasks) {
          tokensUsed += tasks.tokensUsed(judge.id, TaskRubric.VERSION)
          pendingTasks = JudgeGate.split(new ProjectTaskJobs(dbPath).refs(caseName), settings).send
            .filter((t) => tasks.get(t, judge.id, TaskRubric.VERSION) === null).length
          firstTasks = pendingTasks > 0 && !tasks.answered(judge.id)
        }
      } finally {
        store.close()
      }
      if (pending + pendingTasks > 0) this.deps.start?.(caseName)
      const parts: string[] = []
      if (firstTasks) parts.push(ReportJudge.WHOLE_TASKS)
      const left = [pendingTasks > 0 ? `${pendingTasks} more ${pendingTasks === 1 ? 'task' : 'tasks'}` : '', pending > 0 ? `${pending} more steps` : ''].filter(Boolean)
      if (left.length > 0) parts.push(`The judge is working in the background on ${left.join(' and ')}. The next report includes them.`)
      if (held > 0) parts.push(ReportJudge.heldNotice(held, settings, caseName))
      const notice = parts.length > 0 ? parts.join(' ') : null
      return { judgeId: judge.id, kind: judge.kind, name: judge.name, tokensUsed, answers, notice, held, consent, tested, testedRight, testedOf }
    } catch (e) {
      return off(`The judge is off: ${e instanceof Error ? e.message : String(e)}. The rest of the report is unchanged.`)
    }
  }

  /** why steps were not checked, and the two commands that check them later if the user wants */
  static heldNotice(held: number, settings: JudgeSettings, caseName: string): string {
    const steps = `${held} ${held === 1 ? 'step was' : 'steps were'}`
    const head = `${steps} not checked: they were recorded by another company's agent, or by one not known yet, and would go to the judge's company.`
    const allow = JudgeGate.allowCommand(settings)
    return allow === null ? head : `${head} To check them too: tracemill ${allow}, then: tracemill judge run ${caseName}`
  }

  private static open(dbPath: string): SqliteJudgeStore {
    const store = new SqliteJudgeStore()
    store.open(dbPath)
    return store
  }
}
