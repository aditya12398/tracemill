import { Dom } from '../../../../viewer/client/dom'
import { AnswerHead } from './answer-head'
import { ListMemory } from './list-memory'
import type { ListStorySpec, StoryItem } from './template-types'

/** T2: a list on the left that scrolls on its own, the picked item's story on the right. */
export class ListStoryPage {
  static render(host: HTMLElement, spec: ListStorySpec): void {
    const selected = spec.items.find((i) => i.id === spec.selectedId) ?? spec.items[0]
    const rows = spec.items.map((i) => ListStoryPage.row(i, i === selected, spec.linkFor(i.id)))
    const rail = Dom.el('nav', { class: 'tm-t2-rail tm-scroll-own', 'aria-label': spec.answer.question }, ...rows)
    const detail = Dom.el('div', { class: 'tm-t2-detail' })
    if (selected) detail.appendChild(spec.renderDetail(selected.id, spec.scope))
    const next = AnswerHead.next(spec.answer)
    if (next) detail.appendChild(next)
    host.appendChild(Dom.el('div', { class: 'tm-t2-page tm-locked' },
      ...AnswerHead.render(spec.answer),
      Dom.el('div', { class: 'tm-t2' }, rail, detail)))
    if (selected) ListMemory.follow(spec.linkFor(spec.items[0].id), rail, rows[spec.items.indexOf(selected)])
  }

  private static row(item: StoryItem, selected: boolean, href: string): HTMLElement {
    return Dom.el('a', { class: selected ? 'tm-t2-item selected' : 'tm-t2-item', href, 'aria-current': String(selected) },
      Dom.el('span', { class: `tm-tone-dot ${item.tone}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-t2-item-body' },
        Dom.el('span', { class: 'tm-t2-item-title tm-wrap' }, item.title),
        Dom.el('span', { class: 'tm-t2-item-meta tm-wrap' }, item.meta)))
  }
}
