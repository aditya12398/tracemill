import { Dom } from '../../../../viewer/client/dom'
import { PAGE_WORDS } from '../../words/page-words'
import { AnswerHeader } from '../answer-header'
import { NextLink } from '../next-link'
import { SidePanel } from '../side-panel'
import { NumberRow } from './number-row'
import type { AnswerSpec, BigNumber } from './template-types'

/** The top every template shares: question, answer, up to four numbers, one picture. */
export class AnswerHead {
  private static readonly MAX_NUMBERS = 4

  /** Registers the side panel trigger, so it must run during the page's synchronous render. */
  static render(spec: AnswerSpec): HTMLElement[] {
    const header = AnswerHeader.render({ question: spec.question, headline: [Dom.el('span', { class: 'tm-wrap' }, spec.answer)], sub: spec.note })
    const top = Dom.el('div', { class: 'tm-page-top' }, header)
    const extra = spec.numbers.slice(AnswerHead.MAX_NUMBERS)
    const trigger = AnswerHead.trigger(spec, extra)
    if (trigger) top.appendChild(trigger)
    const parts = [top]
    if (spec.numbers.length) parts.push(NumberRow.render(spec.numbers.slice(0, AnswerHead.MAX_NUMBERS)))
    if (spec.hero) parts.push(Dom.el('div', { class: 'tm-page-hero' }, spec.hero))
    return parts
  }

  static next(spec: AnswerSpec): HTMLElement | null {
    return spec.next?.length ? NextLink.row(...spec.next) : null
  }

  private static trigger(spec: AnswerSpec, extra: BigNumber[]): HTMLElement | null {
    const more = spec.more
    if (!more && !extra.length) return null
    const title = more?.title ?? PAGE_WORDS.moreNumbers
    const label = more ? PAGE_WORDS.howMade(more.title) : PAGE_WORDS.moreNumbersLink
    return SidePanel.trigger(more?.id ?? 'numbers', label, () => {
      const body = Dom.el('div', {})
      if (more) body.appendChild(more.body())
      for (const n of extra) {
        body.appendChild(Dom.el('h3', {}, `${n.label}: ${NumberRow.text(n)}`))
        body.appendChild(Dom.el('p', {}, n.hint))
      }
      return { title, body }
    })
  }
}
