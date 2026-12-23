import { Dom } from '../../../../viewer/client/dom'
import { PAGE_WORDS } from '../../words/page-words'
import { AnswerHead } from './answer-head'
import { CappedRows } from './capped-rows'
import { ListMemory } from './list-memory'
import type { ListFilter, ListStorySpec, StoryItem } from './template-types'

/** T2: a list on the left that scrolls on its own, the picked item's story on the right. */
export class ListStoryPage {
  static render(host: HTMLElement, spec: ListStorySpec): void {
    const selected = spec.items.find((i) => i.id === spec.selectedId) ?? spec.items[0]
    const key = ListMemory.key()
    const rail = Dom.el('nav', { class: 'tm-t2-rail tm-scroll-own', 'aria-label': spec.answer.question })
    const selectedRow = CappedRows.fill({
      into: rail,
      count: spec.items.length,
      total: spec.total,
      selected: selected ? spec.items.indexOf(selected) : -1,
      row: (i) => ListStoryPage.row(spec.items[i], spec.items[i] === selected, spec.linkFor(spec.items[i].id)),
      limits: ListMemory.of(key).limits,
      key: '',
    })
    const detail = Dom.el('div', { class: 'tm-t2-detail' })
    if (selected) detail.appendChild(spec.renderDetail(selected.id, spec.scope))
    else if (spec.empty) detail.appendChild(Dom.el('p', { class: 'tm-t2-empty' }, spec.empty))
    const next = AnswerHead.next(spec.answer)
    if (next) detail.appendChild(next)
    host.appendChild(Dom.el('div', { class: 'tm-t2-page tm-locked' },
      ...AnswerHead.render(spec.answer),
      Dom.el('div', { class: 'tm-t2' }, ListStoryPage.left(rail, spec.filters, spec.filtersLabel), detail)))
    ListMemory.follow(key, rail, selectedRow)
  }

  /** with filters, the rail sits under them in one column; without, the rail is the column */
  private static left(rail: HTMLElement, filters: ListFilter[] | undefined, label: string = PAGE_WORDS.filters): HTMLElement {
    if (!filters?.length) return rail
    const tabs = Dom.el('nav', { class: 'tm-t2-filters', 'aria-label': label }, ...filters.map((f) =>
      Dom.el('a', { class: f.active ? 'tm-t2-filter active' : 'tm-t2-filter', href: f.href, 'aria-current': String(f.active) }, `${f.label} ${f.count}`)))
    return Dom.el('div', { class: 'tm-t2-left' }, tabs, rail)
  }

  private static row(item: StoryItem, selected: boolean, href: string): HTMLElement {
    return Dom.el('a', { class: selected ? 'tm-t2-item selected' : 'tm-t2-item', href, 'aria-current': String(selected) },
      Dom.el('span', { class: `tm-tone-dot ${item.tone}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-t2-item-body' },
        Dom.el('span', { class: 'tm-t2-item-title tm-wrap' }, item.title),
        Dom.el('span', { class: 'tm-t2-item-meta tm-wrap' }, item.meta)))
  }
}
