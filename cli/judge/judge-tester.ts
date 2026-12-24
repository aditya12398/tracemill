import { AgreementRun, type AgreementReport } from './agreement-run'
import type { JudgeAdapter, JudgeVerdict } from './judge-adapter'
import type { JudgeSample } from './judge-sample'

export type JudgeTestReport = AgreementReport<JudgeVerdict>

/** runs the marked steps through a judge and counts agreements; the samples carry their own text, so no database is read */
export class JudgeTester {
  constructor(private readonly judge: JudgeAdapter) {}

  async run(samples: JudgeSample[]): Promise<JudgeTestReport> {
    return AgreementRun.over(samples.map((s) => ({ id: s.id, expected: s.expected, ask: () => this.judge.judge(s.step, s.goal) })))
  }
}
