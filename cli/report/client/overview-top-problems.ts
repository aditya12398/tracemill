import { Dom } from '../../viewer/client/dom'
import type { Fact, FactId } from '../facts/fact'
import { FactText } from './fact-text'
import { ReportRouter } from './report-router'
import { FactWords } from './words/fact-words'
import { OverviewWords } from './words/overview-words'

export interface TopProblem {
  id: string
  title: string
  /** the rule's definition; shown only when no real step is on hand */
  detail: string
  stat: string
  href: string
  /** one real step it happened on: time, tool, target and outcome */
  example: string | null
  /** the first fix that can be installed today */
  fix: string | null
  /** what fixing it would save: time lost and tokens, or not measured */
  saves?: string | null
}

const SHOWN = 3
const WARN_MODES = new Set(['cost', 'wrong_file'])

/** "Fix these first": the top three problems on the Overview, each with what happened, its cost and its fix. */
export class OverviewTopProblems {
  /** `facts` gives the findings count for the closing link, the same figure every page shows; notRead: the database could not be read */
  /** one stance, kept on every page: the test loop is how work gets to a pass; it is watched, not listed as a fault */
  static readonly LOOP_NOTE = "Not listed: the test loop ({time.loopShare} of the agent's step time). It is how work gets from a failing test to a passing one, so it is not a mistake to fix; look at it if its share grows."

  static readonly RED = 'Red: steps that failed or were redone.'
  static readonly AMBER = 'Amber: a likely cause to look at, not a failure by itself.'

  /** hasLoop: the flow has a test loop, named in the headline; the note says how it relates to the rows */
  static render(items: TopProblem[], facts: ReadonlyMap<FactId, Fact>, notRead = false, hasLoop = false): HTMLElement {
    const root = Dom.el('section', { class: 'tm-otp', 'data-block-id': 'overview.attention', 'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.attention'] },
      Dom.el('h3', { class: 'tm-otp-title' }, 'Fix these first'))
    if (items.length === 0) {
      root.appendChild(Dom.el('p', { class: 'tm-empty-note' }, notRead ? OverviewWords.PROBLEMS_NOT_READ : OverviewWords.EMPTY_ATTENTION))
      return root
    }
    items.slice(0, SHOWN).forEach((p, i) => {
      const tone = WARN_MODES.has(p.id) ? 'warn' : 'bad'
      const row = Dom.el('div', { class: 'tm-otp-row', style: `--i: ${i}` },
        Dom.el('span', { class: `tm-otp-name ${tone}` }, Dom.el('span', { class: `tm-dot ${tone}`, 'aria-hidden': 'true' }), p.title),
        Dom.el('span', { class: 'tm-otp-stat' }, p.stat),
        p.example !== null
          ? Dom.el('span', { class: 'tm-otp-example' }, p.example)
          : Dom.el('span', { class: 'tm-otp-detail' }, p.detail),
        Dom.el('a', { class: 'tm-btn-link tm-otp-fix', href: p.href }, p.fix !== null ? `Fix: ${p.fix} ›` : 'See the fixes ›'),
        ...(p.saves ? [Dom.el('span', { class: 'tm-otp-saves tm-muted' }, p.saves)] : []))
      root.appendChild(row)
    })
    // the dot colours, in one line, for the colours on screen
    const tones = new Set(items.slice(0, SHOWN).map((p) => (WARN_MODES.has(p.id) ? 'warn' : 'bad')))
    root.appendChild(Dom.el('p', { class: 'tm-otp-note tm-muted' }, [tones.has('bad') ? OverviewTopProblems.RED : '', tones.has('warn') ? OverviewTopProblems.AMBER : ''].filter(Boolean).join(' ')))
    // the fixes come first; the note on what is not listed follows them, one line
    if (hasLoop) root.appendChild(FactText.el('p', { class: 'tm-otp-note tm-muted' }, OverviewTopProblems.LOOP_NOTE, facts))
    root.appendChild(FactText.el('a', { class: 'tm-btn-link tm-otp-all', href: ReportRouter.link('problems', 'causes') }, FactWords.allFindings(facts), facts))
    return root
  }
}
