import { Dom } from '../../../viewer/client/dom'
import { Format } from '../../../viewer/client/format'
import type { JudgeDisplayRow } from '../../report-data'
import { JudgeTrust } from '../judge-trust'
import { ReportRouter } from '../report-router'
import { DotField } from '../ui/dot-field'
import { Motion } from '../ui/motion'
import { NextLink } from '../ui/next-link'
import { JUDGE_PANEL_WORDS as W } from '../words/judge-panel-words'
import { PAGE_WORDS } from '../words/page-words'
import { SCORE_WORDS } from '../words/score-words'
import { JudgeCommandLine } from './judge-command-line'
import type { JudgeState } from './judge-state'

const MAX_DOTS = 400
/** above this share of unsure answers the judge is not called working */
const UNSURE_LIMIT = 0.15

/** The side panel "How the judge works": what is read and sent, its answers on steps, every judge, and how to change it. */
export class JudgePanel {
  static body(state: JudgeState, demo: boolean): HTMLElement {
    const { judge } = state
    const p = (text: string): HTMLElement => Dom.el('p', {}, text)
    const section = (heading: string, ...kids: HTMLElement[]): HTMLElement => Dom.el('section', {}, Dom.el('h3', {}, heading), ...kids)
    const on = state.phase === 'on'
    return Dom.el('div', { class: 'tm-judge-panel' },
      ...(demo ? [p(W.sample)] : []),
      section(W.reads.heading,
        ...(state.phase === 'not-asked' ? [p(W.reads.notAsked)] : []),
        p(W.reads.intro),
        Dom.el('ul', {}, Dom.el('li', {}, W.reads.steps), Dom.el('li', {}, W.reads.tasks)),
        p(W.reads.never), p(W.reads.where)),
      section(W.tasks.heading, p(W.tasks.order), p(state.tasks ? W.tasks.judged(state.tasks.judged) : PAGE_WORDS.notMeasured)),
      JudgePanel.steps(state),
      section(W.tokensHeading, p(on ? Format.tokens(judge.tokensUsed) : PAGE_WORDS.notMeasured)),
      section(W.held.heading, ...JudgePanel.held(state)),
      section(W.change.heading,
        p(W.change.readOnly),
        p(W.change.inSession), JudgeCommandLine.render(W.change.slashCommand),
        p(W.change.inTerminal), JudgeCommandLine.render(W.change.terminalCommand),
        p(W.change.choices), p(W.change.confirmSend),
        p(judge.localFound ? W.change.localFound(judge.localFound) : W.change.localNone)),
      section(W.judges.heading, ...JudgePanel.rows(state).map((r) => JudgePanel.judge(r))),
      section(SCORE_WORDS.selfPreferenceTitle, p(SCORE_WORDS.selfPreferenceBody)),
      NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'evidence'))))
  }

  private static rows(state: JudgeState): JudgeDisplayRow[] {
    return state.judge.rows.length > 0
      ? state.judge.rows
      : W.judges.fallback.map((r) => ({ ...r, testedRight: null, testedOf: null }) as JudgeDisplayRow)
  }

  private static steps(state: JudgeState): HTMLElement {
    const { judge } = state
    const el = Dom.el('section', { class: 'tm-judge-steps' }, Dom.el('h3', {}, W.steps.heading), Dom.el('p', {}, W.steps.question))
    const say = (text: string, attrs: Record<string, string> = {}): void => { el.appendChild(Dom.el('p', attrs, text)) }
    if (state.phase !== 'on') say(W.steps.off)
    else {
      const byVersion = JudgeTrust.answersByVersion(judge)
      const { yes, no, unsure } = byVersion?.counts ?? judge.answers ?? { yes: 0, no: 0, unsure: 0 }
      const total = yes + no + unsure
      say(JudgePanel.status(state, total, unsure))
      if (total > 0) {
        say(W.steps.total(yes, no, unsure, Math.round((unsure * 100) / total)))
        say(W.steps.limit)
        const k = Math.max(1, Math.ceil(total / MAX_DOTS))
        const dots = Math.ceil(total / k)
        const field = DotField.render({
          yes: Math.round(yes / k), no: Math.round(no / k), unsure: Math.max(0, dots - Math.round(yes / k) - Math.round(no / k)),
          perRow: 36, label: W.steps.dotsLabel(total, yes, no, unsure),
        })
        el.appendChild(field.el)
        Motion.onVisible(field.el, field.play)
        say(W.steps.perDot(k))
      }
      if (byVersion?.olderLeftOut) say(W.steps.older)
    }
    el.appendChild(Dom.el('h3', {}, W.agree.heading))
    const active = state.phase === 'on' ? judge.rows.find((r) => r.id === judge.active) : undefined
    if (active && active.testedRight !== null && active.testedOf !== null) {
      const passes = active.testedRight >= W.steps.passAt
      say(`${active.testedRight} of ${active.testedOf}`)
      say(passes ? W.agree.pass : W.agree.below, { class: passes ? 'tm-good' : 'tm-bad' })
    } else say(W.agree.notTested)
    say(W.agree.how)
    el.appendChild(JudgeCommandLine.render(W.agree.mark))
    el.appendChild(JudgeCommandLine.render(W.agree.test))
    return el
  }

  /** never says "working" unless the judge passed the user's own marks on steps */
  private static status(state: JudgeState, total: number, unsure: number): string {
    const { tested } = JudgeTrust.of(state.judge)
    const name = state.name ?? ''
    const high = total > 0 && unsure / total > UNSURE_LIMIT
    const base = total === 0 ? W.steps.noAnswers
      : high ? W.steps.unsure(Math.round((unsure * 100) / total))
        : tested === 'passed' ? W.steps.working(name, total) : W.steps.on(name, total)
    if (tested === 'passed') return base
    return `${base} ${tested === 'failed' ? W.steps.failed : W.steps.notTested}`
  }

  private static held(state: JudgeState): HTMLElement[] {
    const { held, active } = state.judge
    if (state.phase !== 'on' || held === undefined) return [Dom.el('p', {}, PAGE_WORDS.notMeasured)]
    if (held === 0) return [Dom.el('p', {}, W.held.none)]
    const kind = active as string
    return [Dom.el('p', {}, W.held.some(held)), ...(kind === 'claude' || kind === 'agy' ? [JudgeCommandLine.render(W.held.allow(kind))] : [])]
  }

  private static judge(row: JudgeDisplayRow): HTMLElement {
    const tested = row.testedRight === null || row.testedOf === null
      ? W.judges.notTested
      : W.judges.result(row.testedRight, row.testedOf, row.testedRight >= W.steps.passAt)
    const facts: [string, string][] = [[W.judges.licence, row.licence], [W.judges.where, row.runsWhere], [W.judges.cost, row.cost], [W.judges.tested, tested]]
    return Dom.el('div', { class: 'tm-judge-each', 'data-judge-id': row.id },
      Dom.el('h4', {}, row.name),
      Dom.el('p', {}, row.subtitle),
      Dom.el('dl', {}, ...facts.flatMap(([k, v]) => [Dom.el('dt', {}, k), Dom.el('dd', {}, v)])))
  }
}
