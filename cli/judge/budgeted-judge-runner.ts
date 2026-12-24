import { BudgetedLoop } from './budgeted-loop'
import type { JudgeAdapter, JudgeResult } from './judge-adapter'
import type { JudgeJob, JudgeRunReport, JudgeRunner } from './judge-runner'
import { JudgeRubric } from './judge-rubric'
import type { JudgeStore } from './judge-store'

/** Judges only the jobs it is given, one call per uncached step, until the token budget is spent. Cached answers are always served. */
export class BudgetedJudgeRunner implements JudgeRunner {
  constructor(
    private readonly judge: JudgeAdapter,
    private readonly store: JudgeStore,
    private readonly budgetTokens: number,
    private readonly rubricVersion: number = JudgeRubric.VERSION,
    private readonly outOfTime: () => boolean = () => false,
    /** tokens the tasks of the same run used from this budget */
    private readonly alreadySpent = 0,
  ) {}

  async run(jobs: JudgeJob[]): Promise<JudgeRunReport> {
    const results = new Map<string, JudgeResult>()
    const report: JudgeRunReport = {
      results, judged: 0, cached: 0, skipped: 0, tokensUsed: 0, budget: this.budgetTokens, stopped: 'none', notice: null,
    }
    this.store.saveJudge({
      id: this.judge.id, kind: this.judge.kind, name: this.judge.name, licence: this.judge.licence,
      runs_where: this.judge.runsWhere, rubric_version: this.rubricVersion,
    })
    const counts = await new BudgetedLoop(this.budgetTokens, this.alreadySpent, this.outOfTime).run(
      jobs,
      ({ step }) => {
        const hit = this.store.getJudgment(step.id, this.judge.id, this.rubricVersion)
        if (hit !== null) results.set(step.id, { verdict: hit.verdict, reason: hit.reason, tokens: hit.tokens })
        return hit !== null
      },
      async ({ step, goal }) => {
        const r = await this.judge.judge(step, goal)
        this.store.putJudgment({ step_id: step.id, judge_id: this.judge.id, rubric_version: this.rubricVersion, verdict: r.verdict, reason: r.reason, tokens: r.tokens })
        results.set(step.id, r)
        return r.tokens
      },
    )
    const { unavailable, unreachable: _, ...rest } = counts
    Object.assign(report, rest)
    report.notice = this.notice(report, unavailable)
    return report
  }

  private notice(r: JudgeRunReport, unavailable: string): string | null {
    if (r.stopped === 'unavailable') return `The judge is off: ${unavailable}. The rest of the report is unchanged.`
    if (r.stopped === 'time') return `The judge ran out of time for this build: ${r.skipped} steps are left for the next build.`
    if (r.stopped === 'budget') {
      return `The judge stopped: this build's budget of ${r.budget} tokens is used up. ${r.skipped} steps were not judged, so the AI-judged parts of the score leave them out. Raise it with: config judge.budgetTokens <number>.`
    }
    return null
  }
}
