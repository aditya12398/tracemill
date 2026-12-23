import { Dom } from '../../../../viewer/client/dom'
import { PAGE_WORDS } from '../../words/page-words'
import { AnswerHead } from './answer-head'
import { NumberRow } from './number-row'
import type { CompareSide, CompareSpec } from './template-types'

/** T4: the shell and the two side names; the page supplies the rows. */
export class ComparePage {
  static render(host: HTMLElement, spec: CompareSpec): void {
    for (const part of AnswerHead.render(spec.answer)) host.appendChild(part)
    host.appendChild(Dom.el('div', { class: 'tm-t4-sides', role: 'group', 'aria-label': PAGE_WORDS.compared },
      ...spec.sides.map((side, index) => ComparePage.side(side, index))))
    host.appendChild(Dom.el('div', { class: 'tm-t4-rows' }, ...spec.rows))
    const next = AnswerHead.next(spec.answer)
    if (next) host.appendChild(next)
  }

  private static side(side: CompareSide, index: number): HTMLElement {
    const box = Dom.el('div', { class: index === 0 ? 'tm-t4-side first' : 'tm-t4-side' },
      Dom.el('h3', { class: 'tm-t4-head' },
        Dom.el('span', { class: 'tm-t4-dot', 'aria-hidden': 'true' }),
        Dom.el('span', { class: 'tm-t4-name tm-wrap' }, side.name)))
    if (side.numbers.length) box.appendChild(NumberRow.render(side.numbers))
    return box
  }
}
