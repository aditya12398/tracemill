import { JudgeText } from './judge-text'
import { JudgeUnavailable } from './judge-unavailable'

export interface AgreementItem<V extends string> { id: string; expected: V; ask: () => Promise<{ verdict: V; reason: string; tokens: number }> }
export interface AgreementReport<V extends string> {
  right: number; of: number; failed: number; tokens: number
  wrong: { id: string; expected: V; got: V | 'error'; reason: string }[]
}

const MAX_WRONG_LISTED = 10
const MAX_FAILS_IN_A_ROW = 3

/** asks a judge about marked items one by one and counts how often it says what the user said */
export class AgreementRun {
  static async over<V extends string>(items: AgreementItem<V>[]): Promise<AgreementReport<V>> {
    const r: AgreementReport<V> = { right: 0, of: items.length, failed: 0, tokens: 0, wrong: [] }
    let answered = false
    let inARow = 0
    for (const item of items) {
      let got: V | 'error' = 'error'
      let reason = 'the judge could not answer'
      try {
        const res = await item.ask()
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
      if (got === item.expected) r.right++
      else if (r.wrong.length < MAX_WRONG_LISTED) r.wrong.push({ id: item.id, expected: item.expected, got, reason: JudgeText.clean(reason) })
    }
    return r
  }
}
