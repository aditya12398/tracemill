import { Dom } from '../../../../viewer/client/dom'
import { PAGE_WORDS } from '../../words/page-words'

export interface CappedList {
  into: HTMLElement
  count: number
  /** how many there are in all, where the page holds back some */
  total?: number
  /** rows drawn before any is asked for; STEP when left out */
  initial?: number
  /** index of the selected row, -1 for none; it is drawn even past the cap */
  selected: number
  row: (index: number) => HTMLElement
  /** where the number of rows asked for is kept between redraws */
  limits: Map<string, number>
  key: string
}

/** Draws a list 50 rows at a time (the first batch may be smaller), with a "Show the other n" link that adds the next 50 in place. */
export class CappedRows {
  private static readonly STEP = 50

  /** Returns the selected row, where this list holds it. */
  static fill(list: CappedList): HTMLElement | null {
    let drawn = Math.min(list.count, list.limits.get(list.key) ?? list.initial ?? CappedRows.STEP)
    const selected = list.selected < 0 ? null : list.row(list.selected)
    const more = Dom.el('button', { type: 'button', class: 'tm-more-rows' })
    const left = Dom.el('p', { class: 'tm-rows-left' })
    const draw = (from: number): HTMLElement | null => {
      let first: HTMLElement | null = null
      for (let i = from; i < drawn; i++) {
        const row = selected && i === list.selected ? selected : list.row(i)
        // appending a row that is already there moves it, which keeps the order
        list.into.appendChild(row)
        first ??= row
      }
      if (selected && list.selected >= drawn) list.into.appendChild(selected)
      CappedRows.tail(list, drawn, more, left)
      return first
    }
    more.addEventListener('click', () => {
      const from = drawn
      drawn = Math.min(list.count, drawn + CappedRows.STEP)
      list.limits.set(list.key, drawn)
      ;(draw(from) as { focus?: (o: { preventScroll: boolean }) => void } | null)?.focus?.({ preventScroll: true })
    })
    draw(0)
    return selected
  }

  /** A link while there are rows to draw, else a plain count of those the page did not hand over. */
  private static tail(list: CappedList, drawn: number, more: HTMLElement, left: HTMLElement): void {
    for (const end of [more, left]) {
      if (end.parentNode === list.into) list.into.removeChild(end)
    }
    const shown = drawn + (list.selected >= drawn ? 1 : 0)
    const hidden = Math.max(list.total ?? list.count, list.count) - shown
    if (hidden <= 0) return
    const end = drawn < list.count ? more : left
    end.textContent = drawn < list.count ? PAGE_WORDS.showOther(hidden) : PAGE_WORDS.notListed(hidden)
    list.into.appendChild(end)
  }
}
