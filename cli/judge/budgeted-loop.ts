import { JudgeUnavailable } from './judge-unavailable'

const MAX_ERRORS_IN_A_ROW = 3

export interface LoopCounts {
  judged: number
  cached: number
  skipped: number
  tokensUsed: number
  stopped: 'none' | 'budget' | 'time' | 'unavailable'
  /** why it stopped when the judge is unavailable, else '' */
  unavailable: string
  /** true when the judge itself could not be reached, so another call would fail too */
  unreachable: boolean
}

/** One call per job that has no stored answer, until the token budget is spent. Stored answers are always served. */
export class BudgetedLoop {
  /** alreadySpent: tokens another part of the same run used from this budget */
  constructor(private readonly budgetTokens: number, private readonly alreadySpent = 0, private readonly outOfTime: () => boolean = () => false) {}

  /** `ask` judges one job, stores the answer and returns its tokens */
  async run<J>(jobs: J[], stored: (job: J) => boolean, ask: (job: J) => Promise<number>): Promise<LoopCounts> {
    const c: LoopCounts = { judged: 0, cached: 0, skipped: 0, tokensUsed: 0, stopped: 'none', unavailable: '', unreachable: false }
    let errorsInARow = 0
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i]!
      if (stored(job)) {
        c.cached++
        continue
      }
      if (this.outOfTime()) {
        c.skipped++
        c.stopped = 'time'
        continue
      }
      if (this.alreadySpent + c.tokensUsed >= this.budgetTokens) {
        c.skipped++
        c.stopped = 'budget'
        continue
      }
      try {
        c.tokensUsed += await ask(job)
        c.judged++
        errorsInARow = 0
      } catch (e) {
        if (e instanceof JudgeUnavailable) return { ...c, stopped: 'unavailable', skipped: c.skipped + jobs.length - i, unavailable: e.message, unreachable: true }
        c.skipped++
        if (++errorsInARow >= MAX_ERRORS_IN_A_ROW) return { ...c, stopped: 'unavailable', skipped: c.skipped + jobs.length - i - 1, unavailable: 'the judge kept failing' }
      }
    }
    return c
  }
}
