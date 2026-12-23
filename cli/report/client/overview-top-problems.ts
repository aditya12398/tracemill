import { Dom } from '../../viewer/client/dom'
import { HeaderMenus } from './header-menus'
import type { MustFixRow } from './overview-model'
import { HintTip } from './ui/hint-tip'
import { OVERVIEW_V1_WORDS as V1 } from './words/overview-v1-words'
import { OverviewWords } from './words/overview-words'

const COPIED_MS = 2000

/** "Must fix" on the Overview: the top three mistakes, each with its figures and one click to copy its fix. */
export class OverviewTopProblems {
  /** notRead: the database could not be read */
  static render(rows: MustFixRow[], notRead = false): HTMLElement {
    const root = Dom.el('section', { class: 'tm-otp', 'data-block-id': 'overview.attention', 'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.attention'] },
      Dom.el('h3', { class: 'tm-otp-title tm-h2' }, V1.mustFix.title))
    if (rows.length === 0) {
      root.appendChild(Dom.el('p', { class: 'tm-empty-note' }, notRead ? OverviewWords.PROBLEMS_NOT_READ : OverviewWords.EMPTY_ATTENTION))
      return root
    }
    root.appendChild(Dom.el('div', {}, ...rows.map((row, i) => Dom.el('div', { class: 'tm-otp-row', style: `--i: ${i}` },
      Dom.el('span', { class: 'tm-otp-rank' }, String(i + 1)),
      Dom.el('div', { class: 'tm-otp-body' },
        Dom.el('a', { class: 'tm-otp-name', href: row.href }, row.title),
        HintTip.attach(Dom.el('span', { class: 'tm-otp-stat tm-hinted' }, row.meta), row.id.startsWith('rule:') ? V1.mustFix.ruleHint : V1.mustFix.lostHint)),
      OverviewTopProblems.action(row, i === 0)))))
    return root
  }

  /** the first row's copy is the page's one button; a fix with nothing to paste links to where it is explained */
  private static action(row: MustFixRow, first: boolean): HTMLElement {
    const text = row.copy
    if (text === null) return Dom.el('a', { class: 'tm-btn-link', href: row.href }, V1.mustFix.see)
    const label = first ? V1.mustFix.copy : `${V1.mustFix.copy} ›`
    const button = Dom.el('button', { type: 'button', class: first ? 'tm-btn-primary' : 'tm-btn-link', title: text }, label)
    button.addEventListener('click', () => {
      OverviewTopProblems.copy(text)
      button.textContent = V1.mustFix.copied
      const timer = setTimeout(() => { button.textContent = label }, COPIED_MS)
      if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') timer.unref()
    })
    return button
  }

  /** the clipboard, or a hidden text area where a file page is refused it */
  static copy(text: string): void {
    if (typeof navigator !== 'undefined' && typeof navigator?.clipboard?.writeText === 'function') {
      HeaderMenus.copy(text)
      return
    }
    if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') return
    const area = Dom.el('textarea', { readonly: '', style: 'position: fixed; left: -9999px;' }) as HTMLTextAreaElement
    area.value = text
    document.body.appendChild(area)
    area.select?.()
    try {
      document.execCommand('copy')
    } catch {
      /* ignore unavailable copy command */
    }
    area.remove()
  }
}
