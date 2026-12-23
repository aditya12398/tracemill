import { Dom } from '../../../../viewer/client/dom'
import { AnswerHead } from './answer-head'
import { CappedRows } from './capped-rows'
import { ListMemory } from './list-memory'
import type { BrowseGroup, BrowseSpec, StoryItem } from './template-types'

/** T3: grouped rows on the left that scroll on their own, the picked item's detail on the right. */
export class BrowsePage {
  static render(host: HTMLElement, spec: BrowseSpec): void {
    const items = spec.groups.flatMap((g) => g.items)
    const selected = items.find((i) => i.id === spec.selectedId) ?? items[0]
    const key = ListMemory.key()
    const memory = ListMemory.of(key)
    let selectedRow: HTMLElement | null = null
    const groups = spec.groups.map((group) => {
      const open = selected ? group.items.includes(selected) : group === spec.groups[0]
      const box = BrowsePage.group(group, open, memory.open)
      const row = CappedRows.fill({
        into: box,
        count: group.items.length,
        total: group.total,
        initial: spec.initial,
        selected: selected ? group.items.indexOf(selected) : -1,
        row: (i) => BrowsePage.row(group.items[i], group.items[i] === selected, spec.linkFor(group.items[i].id)),
        limits: memory.limits,
        key: group.tag,
      })
      selectedRow ??= row
      return box
    })
    const list = Dom.el('nav', { class: 'tm-t3-list tm-scroll-own', 'aria-label': spec.answer.question }, ...groups)
    const detail = Dom.el('div', { class: 'tm-t3-detail' })
    if (selected) detail.appendChild(spec.renderDetail(selected.id))
    const next = AnswerHead.next(spec.answer)
    if (next) detail.appendChild(next)
    host.appendChild(Dom.el('div', { class: 'tm-t3-page tm-locked' },
      ...AnswerHead.render(spec.answer),
      Dom.el('div', { class: 'tm-t3' }, list, detail)))
    ListMemory.follow(key, list, selectedRow)
  }

  private static group(group: BrowseGroup, holdsSelected: boolean, opened: Set<string>): HTMLElement {
    const head = Dom.el('summary', { class: 'tm-t3-head' },
      Dom.el('span', { class: `tm-tone-dot ${group.tone}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-t3-tag tm-wrap' }, group.tag),
      Dom.el('span', { class: 'tm-t3-count' }, (group.total ?? group.items.length).toLocaleString('en-US')))
    const box = Dom.el('details', { class: 'tm-t3-group' }, head)
    if (holdsSelected || opened.has(group.tag)) box.setAttribute('open', '')
    box.addEventListener('toggle', () => {
      if ((box as HTMLDetailsElement).open) opened.add(group.tag)
      else opened.delete(group.tag)
    })
    return box
  }

  private static row(item: StoryItem, selected: boolean, href: string): HTMLElement {
    return Dom.el('a', { class: selected ? 'tm-t3-item selected' : 'tm-t3-item', href, 'aria-current': String(selected) },
      Dom.el('span', { class: 'tm-t3-meta tm-wrap' }, item.meta),
      Dom.el('span', { class: 'tm-t3-title tm-wrap' }, item.title))
  }
}
