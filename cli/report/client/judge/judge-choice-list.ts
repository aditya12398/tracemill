import { Harness } from '../../../../hooks/process/harness'
import type { ProcessEvent } from '../../../../hooks/process/event'
import { Dom } from '../../../viewer/client/dom'
import { JUDGE_PAGE_WORDS } from '../words/judge-page-words'
import { JUDGE_CHOICES, type JudgeChoice } from './judge-choice'
import { JudgeCommandLine } from './judge-command-line'
import type { JudgeState } from './judge-state'

const W = JUDGE_PAGE_WORDS.choose

/** The judges to choose from. One is open at a time and shows its command, where steps go and the rough cost. */
export class JudgeChoiceList {
  /** the judge last opened, so a redraw of the same report keeps it */
  private static readonly opened = new WeakMap<object, string>()

  static render(state: JudgeState, events: ProcessEvent[], demo = false): HTMLElement {
    const harnesses = new Set(events.map((e) => Harness.of(e)))
    const suggested = JUDGE_CHOICES.filter((c) => c.suits.some((h) => harnesses.has(h)))
    const inUse = state.phase === 'on' ? JUDGE_CHOICES.find((c) => c.id === (state.judge.active as string)) : undefined
    const first = JudgeChoiceList.opened.get(state.judge) ?? (inUse ?? suggested[0] ?? JUDGE_CHOICES[0]!).id

    const tests = state.tasks?.tests ?? {}
    const rows = JUDGE_CHOICES.map((choice) => {
      const end = choice === inUse ? { class: 'tm-judge-row-end tm-good', text: demo ? W.inUseSample : W.inUse }
        : suggested.includes(choice) ? { class: 'tm-judge-row-end tm-good', text: W.suggested }
          : { class: 'tm-judge-row-end', text: tests[choice.id] ? W.testedBefore(tests[choice.id]!.right, tests[choice.id]!.of) : W.notTested }
      const detailId = `tm-judge-choice-${choice.id}`
      const head = Dom.el('button', { type: 'button', class: 'tm-judge-choice-head', 'aria-controls': detailId },
        Dom.el('span', { class: 'tm-judge-row-name' }, choice.name),
        Dom.el('span', { class: 'tm-judge-row-note' }, choice.runsOn),
        Dom.el('span', { class: end.class }, end.text))
      const detail = Dom.el('div', { id: detailId, class: 'tm-judge-choice-detail' },
        ...choice.commands.map((c) => JudgeCommandLine.render(c)),
        Dom.el('p', {}, JudgeChoiceList.detail(choice, state)))
      const el = Dom.el('div', { class: 'tm-judge-choice', 'data-choice': choice.id }, head, detail)
      const open = (on: boolean): void => {
        el.setAttribute('class', on ? 'tm-judge-choice open' : 'tm-judge-choice')
        head.setAttribute('aria-expanded', String(on))
        if (on) detail.removeAttribute('hidden')
        else detail.setAttribute('hidden', '')
      }
      head.addEventListener('click', () => {
        JudgeChoiceList.opened.set(state.judge, choice.id)
        for (const row of rows) row.open(row.id === choice.id)
      })
      open(choice.id === first)
      return { id: choice.id, el, open }
    })
    return Dom.el('div', { class: 'tm-judge-choices' }, ...rows.map((r) => r.el),
      ...(state.phase === 'on' || state.phase === 'stopped' ? [JudgeCommandLine.render('/tracemill judge off', W.turnOff)] : []))
  }

  private static detail(choice: JudgeChoice, state: JudgeState): string {
    if (choice.id !== 'local') return choice.detail
    const { localFound } = state.judge
    return `${choice.detail} ${localFound ? W.localFound(localFound) : W.localNone}`
  }
}
