import { Dom } from '../../../../viewer/client/dom'
import { PAGE_WORDS } from '../../words/page-words'
import { HintTip } from '../hint-tip'
import type { BigNumber } from './template-types'

/** A row of big numbers, each with a one-line hint on hover, keyboard focus and tap. */
export class NumberRow {
  static render(numbers: BigNumber[]): HTMLElement {
    return Dom.el('div', { class: 'tm-stats' }, ...numbers.map((n) => NumberRow.stat(n)))
  }

  static text(number: BigNumber): string {
    return number.missing ? PAGE_WORDS.notMeasured : number.value
  }

  private static stat(number: BigNumber): HTMLElement {
    const tone = number.missing ? 'missing' : number.tone
    const value = Dom.el('span', { class: ['tm-num', number.size, tone].filter(Boolean).join(' ') }, NumberRow.text(number))
    if (number.grade && !number.missing) value.appendChild(Dom.el('span', { class: 'tm-grade' }, number.grade))
    return HintTip.attach(Dom.el('div', { class: 'tm-stat' },
      value,
      Dom.el('span', { class: 'tm-num-label tm-wrap' }, number.label)), number.hint)
  }
}
