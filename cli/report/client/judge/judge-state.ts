import type { JudgeStatusSnapshot } from '../../report-data'
import type { TaskSettling } from '../../task-settling'
import { JudgeTrust } from '../judge-trust'
import { JUDGE_PAGE_WORDS } from '../words/judge-page-words'
import { JUDGE_CHOICES } from './judge-choice'

/** not-asked and off: nobody turned it on; stopped: turned on, but it did not run for this report */
export type JudgePhase = 'not-asked' | 'off' | 'stopped' | 'on'

const W = JUDGE_PAGE_WORDS.headline

/** What the Judge page, the score and the header say about the judge, read from the report in one place. */
export class JudgeState {
  readonly phase: JudgePhase
  readonly tasks: TaskSettling | null

  constructor(readonly judge: JudgeStatusSnapshot) {
    const { consent } = JudgeTrust.of(judge)
    const off = judge.active === '' || judge.active === 'off' || judge.activeLabel === 'Off'
    this.phase = consent === 'not-asked' ? 'not-asked' : !off ? 'on' : consent === 'yes' ? 'stopped' : 'off'
    this.tasks = judge.tasks ?? null
  }

  /** the judge's short name; null while none runs */
  get name(): string | null {
    if (this.phase !== 'on') return null
    const label = this.judge.activeLabel.replace(/ \([^()]*\)$/, '')
    return this.judge.active === 'claude' && /^(Your Claude|Claude Haiku)$/.test(label) ? JUDGE_CHOICES[0]!.name : label
  }

  /** some answers were tested, but fewer than a full test needs */
  get shortTest(): boolean {
    return this.tasks?.test != null && this.tasks.standing === 'untested'
  }

  headline(): string {
    if (this.tasks?.marksError !== undefined) return W.marksError
    return `${this.settledPart()} ${this.judgePart()}`
  }

  private settledPart(): string {
    if (!this.tasks) return W.notMeasured
    const { mark, logs, judge, open } = this.tasks.counts
    const total = mark + logs + judge + open
    return total === 0 ? W.noTasks : W.settled(logs, total)
  }

  private judgePart(): string {
    if (this.phase === 'not-asked') return W.notAsked
    if (this.phase === 'off') return W.off
    if (this.phase === 'stopped') return W.stopped
    if (!this.tasks) return W.on
    if (this.tasks.standing === 'failed') return W.failed
    if (this.tasks.standing === 'untested') return this.shortTest ? W.shortTest : W.untested
    return this.tasks.counts.judge > 0 ? W.passed(this.tasks.counts.judge) : W.passedNone
  }
}
