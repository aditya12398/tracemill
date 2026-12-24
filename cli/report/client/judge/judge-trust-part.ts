import { Dom } from '../../../viewer/client/dom'
import type { TaskSettling } from '../../task-settling'
import { SidePanel } from '../ui/side-panel'
import { NumberRow } from '../ui/templates/number-row'
import type { BigNumber } from '../ui/templates/template-types'
import { JUDGE_PAGE_WORDS } from '../words/judge-page-words'
import { JudgeCommandLine } from './judge-command-line'
import { JudgeDisagreements } from './judge-disagreements'
import type { JudgeState } from './judge-state'

const W = JUDGE_PAGE_WORDS.trust
/** marked tasks a full test needs, where the report does not say */
const NEEDED = 30

/** Whether the judge can be trusted: its test on the user's own marks, and how to run it. */
export class JudgeTrustPart {
  /** Registers a side panel trigger, so it must run during the page's synchronous render. */
  static render(state: JudgeState): HTMLElement {
    const { tasks, judge } = state
    const needed = tasks?.marked.needed ?? NEEDED
    const count = tasks?.disagreements.length ?? 0
    const broken = tasks?.marksError
    return Dom.el('div', { class: 'tm-judge-trust' },
      NumberRow.render([JudgeTrustPart.right(tasks, needed), JudgeTrustPart.marked(tasks, needed)]),
      Dom.el('p', broken === undefined ? {} : { class: 'tm-bad' }, broken === undefined ? JudgeTrustPart.line(state, needed) : W.marksError(broken)),
      ...(judge.notice ? [Dom.el('p', { role: 'status' }, judge.notice)] : []),
      JudgeCommandLine.render('npx tracemill@beta judge mark --tasks', W.markCommand),
      JudgeCommandLine.render('npx tracemill@beta judge test --tasks', W.testCommand),
      SidePanel.trigger('disagreements', count > 0 ? W.disagreements(count) : W.disagreementsLink, () => ({
        title: JUDGE_PAGE_WORDS.disagreements.title,
        body: JudgeDisagreements.body(tasks),
      })))
  }

  private static right(tasks: TaskSettling | null, needed: number): BigNumber {
    if (!tasks) return { value: '', missing: true, label: W.rightMissing, hint: W.rightHint }
    if (!tasks.test) return { value: W.notTested, label: W.needs(needed), hint: W.rightHint }
    const { right, of, low, high } = tasks.test
    const tone = tasks.standing === 'passed' ? 'good' : tasks.standing === 'failed' ? 'bad' : undefined
    return { value: `${right} of ${of}`, label: W.right(low, high), hint: W.rightHint, tone }
  }

  private static marked(tasks: TaskSettling | null, needed: number): BigNumber {
    if (!tasks || tasks.marksError !== undefined) return { value: '', missing: true, label: W.marked, hint: W.markedHint }
    const { sure } = tasks.marked
    return sure > needed
      ? { value: sure.toLocaleString('en-US'), label: W.markedOver(needed), hint: W.markedHint }
      : { value: `${sure} of ${needed}`, label: W.marked, hint: W.markedHint }
  }

  private static line(state: JudgeState, needed: number): string {
    if (state.tasks?.standing === 'passed') return W.passed
    if (state.tasks?.standing === 'failed') return W.failed(needed)
    return state.shortTest ? W.shortTest(needed) : W.untested(needed)
  }
}
