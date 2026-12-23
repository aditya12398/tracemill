import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import type { JudgeAdapter, JudgeVerdict } from '../judge/judge-adapter'
import { JudgeGate } from '../judge/judge-gate'
import type { JudgeJob } from '../judge/judge-runner'
import { JudgeRubric } from '../judge/judge-rubric'
import { ProjectJudgeJobs } from '../judge/project-judge-jobs'
import { ReportJudge, type ReportJudgeOutcome } from '../judge/report-judge'
import { SqliteJudgeStore } from '../judge/sqlite-judge-store'

interface Answer { verdict: JudgeVerdict; reason: string; tokens: number }

/** Fills the demo database with made-up AI check answers, then reads them back through the real ReportJudge. No model is called. */
export class DemoJudge {
  static readonly NAME = 'The sample AI check'
  static readonly NOTICE = 'Sample answers for a made-up project. No model was called.'
  private static readonly ID = 'demo-judge'

  /** writes the answers, then reads them back the way a report does */
  static async run(dbPath: string, caseName: string): Promise<ReportJudgeOutcome> {
    const settings = JudgeSettingsReader.from({ kind: 'claude' })
    const jobs = JudgeGate.split(new ProjectJudgeJobs(dbPath).jobs(caseName), settings).send
    const answers = DemoJudge.answers(jobs)
    const store = new SqliteJudgeStore()
    store.open(dbPath)
    try {
      store.saveJudge({ id: DemoJudge.ID, kind: 'claude', name: DemoJudge.NAME, licence: '', runs_where: 'your Claude', rubric_version: JudgeRubric.VERSION })
      jobs.forEach((job, i) => {
        const a = answers[i]!
        store.putJudgment({ step_id: job.step.id, judge_id: DemoJudge.ID, rubric_version: JudgeRubric.VERSION, verdict: a.verdict, reason: a.reason, tokens: a.tokens })
      })
      store.recordTest(DemoJudge.ID, JudgeRubric.VERSION, 29, 30)
    } finally {
      store.close()
    }
    const judge: JudgeAdapter = {
      id: DemoJudge.ID, kind: 'claude', name: DemoJudge.NAME, licence: '', runsWhere: 'your Claude',
      judge: async () => { throw new Error('the demo calls no model') },
    }
    const chooser = { choose: async () => ({ judge, reason: 'demo', offer: null }) }
    return { ...(await new ReportJudge({ env: {}, chooser }).run(dbPath, caseName, settings)), notice: DemoJudge.NOTICE }
  }

  /** one made-up answer per job, in job order; the same jobs always get the same answers */
  private static answers(jobs: JudgeJob[]): Answer[] {
    const repeated = DemoJudge.repeatedFailures(jobs)
    const out: Answer[] = []
    jobs.forEach((job, i) => {
      const s = job.step
      const tokens = 1_100 + (i % 5) * 25
      if (repeated.has(i)) return out.push({ verdict: 'no', reason: 'The same step failed before and was repeated.', tokens })
      if (i % 23 === 22) return out.push({ verdict: 'unsure', reason: 'The step does not say enough to judge it.', tokens })
      out.push({ verdict: 'yes', reason: 'A normal step for this stage.', tokens })
    })
    return out
  }

  /** jobs are newest first; a step is repeated when an older step of the same task, tool and command failed too */
  private static repeatedFailures(jobs: JudgeJob[]): Set<number> {
    const failed = new Set<string>()
    const out = new Set<number>()
    for (let i = jobs.length - 1; i >= 0; i--) {
      const job = jobs[i]!
      const s = job.step
      const key = `${job.goal}|${s.id.split(':')[0]}|${s.tool}|${s.cmd_head}`
      if (s.outcome !== 'fail') continue
      if (failed.has(key)) out.add(i)
      failed.add(key)
    }
    return out
  }
}
