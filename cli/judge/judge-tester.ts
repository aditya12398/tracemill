import type { JudgeAdapter, JudgeVerdict } from './judge-adapter'
import type { JudgeSample } from './judge-sample'
import { JudgeText } from './judge-text'
import { JudgeUnavailable } from './judge-unavailable'

export interface JudgeTestReport {
  right: number; of: number; failed: number; tokens: number
  wrong: { id: string; expected: JudgeVerdict; got: JudgeVerdict | 'error'; reason: string }[]
}

const MAX_WRONG_LISTED = 10
const MAX_FAILS_IN_A_ROW = 3

/** runs the marked steps through a judge and counts agreements; the samples carry their own text, so no database is read */
export class JudgeTester {
  constructor(private readonly judge: JudgeAdapter) {}

  async run(samples: JudgeSample[]): Promise<JudgeTestReport> {
    const r: JudgeTestReport = { right: 0, of: samples.length, failed: 0, tokens: 0, wrong: [] }
    let answered = false
    let inARow = 0
    for (const s of samples) {
      let got: JudgeVerdict | 'error' = 'error'
      let reason = 'the judge could not answer'
      try {
        const res = await this.judge.judge(s.step, s.goal)
        got = res.verdict
        reason = res.reason
        r.tokens += res.tokens
        answered = true
        inARow = 0
      } catch (e) {
        if (!answered && e instanceof JudgeUnavailable) throw e
        if (!(e instanceof Error)) throw e
        r.failed++
        reason = e.message
        if (++inARow >= MAX_FAILS_IN_A_ROW) throw new JudgeUnavailable('the judge stopped answering')
      }
      if (got === s.expected) r.right++
      else if (r.wrong.length < MAX_WRONG_LISTED) r.wrong.push({ id: s.id, expected: s.expected, got, reason: JudgeText.clean(reason) })
    }
    return r
  }
}
