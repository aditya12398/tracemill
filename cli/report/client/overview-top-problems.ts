import { Dom } from '../../viewer/client/dom'
import { ReportRouter } from './report-router'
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
}

const SHOWN = 3
const WARN_MODES = new Set(['cost', 'wrong_file'])

/** "Fix these first": the top three problems on the Overview, each with what happened, its cost and its fix. */
export class OverviewTopProblems {
  static render(items: TopProblem[], total: number, notRead = false): HTMLElement {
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
        Dom.el('a', { class: 'tm-btn-link tm-otp-fix', href: p.href }, p.fix !== null ? `Fix: ${p.fix} ›` : 'See the fixes ›'))
      root.appendChild(row)
    })
    root.appendChild(Dom.el('a', { class: 'tm-btn-link tm-otp-all', href: ReportRouter.link('problems', 'findings') }, OverviewWords.seeAllFindings(total)))
    return root
  }
}
