import { Dom } from '../../../../viewer/client/dom'
import { PAGE_WORDS } from '../../words/page-words'
import type { BigNumber } from './template-types'

/** A row of big numbers, each with a one-line hint on hover, keyboard focus and tap. */
export class NumberRow {
  private static seq = 0

  static render(numbers: BigNumber[]): HTMLElement {
    return Dom.el('div', { class: 'tm-stats' }, ...numbers.map((n) => NumberRow.stat(n)))
  }

  static text(number: BigNumber): string {
    return number.missing ? PAGE_WORDS.notMeasured : number.value
  }

  private static stat(number: BigNumber): HTMLElement {
    const id = `tm-hint-${++NumberRow.seq}`
    const tone = number.missing ? 'missing' : number.tone
    const tip = Dom.el('span', { id, class: 'tm-hint', role: 'tooltip', hidden: '' }, number.hint)
    const value = Dom.el('span', { class: ['tm-num', number.size, tone].filter(Boolean).join(' ') }, NumberRow.text(number))
    if (number.grade && !number.missing) value.appendChild(Dom.el('span', { class: 'tm-grade' }, number.grade))
    const stat = Dom.el('div', { class: 'tm-stat', tabindex: '0', 'aria-describedby': id },
      value,
      Dom.el('span', { class: 'tm-num-label tm-wrap' }, number.label),
      tip)
    const show = (): void => { tip.removeAttribute('hidden') }
    const hide = (): void => { tip.setAttribute('hidden', '') }
    stat.addEventListener('mouseenter', show)
    stat.addEventListener('mouseleave', hide)
    stat.addEventListener('focus', show)
    stat.addEventListener('blur', hide)
    // a tap does not focus in every browser
    stat.addEventListener('click', show)
    stat.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent | undefined)?.key === 'Escape') hide()
    })
    return stat
  }
}
