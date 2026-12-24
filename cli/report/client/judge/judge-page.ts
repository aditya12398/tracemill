import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { AnswerHead } from '../ui/templates/answer-head'
import { JUDGE_PAGE_WORDS as W } from '../words/judge-page-words'
import { JUDGE_PANEL_WORDS } from '../words/judge-panel-words'
import { JudgeChoiceList } from './judge-choice-list'
import { JudgePanel } from './judge-panel'
import { JudgeSettled } from './judge-settled'
import { JudgeState } from './judge-state'
import { JudgeTrustPart } from './judge-trust-part'

/** Score · Judge: who decided whether each task was done, whether the judge can be trusted, and which one to use. */
export class JudgePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const state = new JudgeState(ctx.data.judge)
    const demo = ctx.data.demo === true
    const sample = demo ? W.sample : null
    host.appendChild(Dom.el('div', { class: 'tm-locked tm-judge' },
      ...AnswerHead.render({
        question: W.question,
        answer: state.headline(),
        numbers: [],
        more: { id: 'how', title: JUDGE_PANEL_WORDS.title, body: () => JudgePanel.body(state, demo) },
      }),
      Dom.el('div', { class: 'tm-judge-split' },
        Dom.el('div', { class: 'tm-judge-side' },
          JudgePage.section(W.settled.heading, sample, ...JudgeSettled.render(state.tasks)),
          JudgePage.section(W.trust.heading, sample, JudgeTrustPart.render(state))),
        Dom.el('div', { class: 'tm-judge-side' },
          JudgePage.section(W.choose.heading, state.phase === 'off' || state.phase === 'not-asked' ? W.choose.off : state.name === null ? null : W.choose.on(state.name),
            JudgeChoiceList.render(state, ctx.data.events, ctx.data.demo === true))))))
  }

  private static section(heading: string, end: string | null, ...kids: HTMLElement[]): HTMLElement {
    return Dom.el('section', {},
      Dom.el('div', { class: 'tm-judge-head' },
        Dom.el('h3', { class: 'tm-h2' }, heading),
        ...(end === null ? [] : [Dom.el('span', { class: 'tm-judge-row-end' }, end)])),
      ...kids)
  }
}
