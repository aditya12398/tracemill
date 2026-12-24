import { Dom } from '../../../../viewer/client/dom'
import { AnswerHead } from './answer-head'
import { CappedRows } from './capped-rows'
import { ListMemory } from './list-memory'
import type { BrowseColumns, BrowseGroup, BrowseSpec, StoryItem } from './template-types'

/** T3: grouped rows on the left that scroll on their own, the picked item's detail on the right. */
export class BrowsePage {
  static render(host: HTMLElement, spec: BrowseSpec): void {
    const key = ListMemory.key()
    const columns = BrowsePage.columns(spec)
    const head = AnswerHead.render(spec.answer)
    if (spec.tools) head[0]!.appendChild(spec.tools)
    host.appendChild(Dom.el('div', { class: 'tm-t3-page tm-locked' }, ...head, columns.element))
    ListMemory.follow(key, columns.list, columns.selectedRow)
  }

  /** The list and the detail alone, for a page that redraws them under its own head. */
  static columns(spec: BrowseSpec): BrowseColumns {
    const items = spec.groups.flatMap((g) => g.items)
    const selected = items.find((i) => i.id === spec.selectedId) ?? items[0]
    const memory = ListMemory.of(ListMemory.key())
    let selectedRow: HTMLElement | null = null
    const table = spec.table
    const fill = (group: BrowseGroup, box: HTMLElement): void => {
      const draw = table?.row ?? spec.row ?? BrowsePage.row
      const row = CappedRows.fill({
        into: box,
        count: group.items.length,
        total: group.total,
        initial: spec.initial,
        selected: selected ? group.items.indexOf(selected) : -1,
        row: (i) => draw(group.items[i], group.items[i] === selected, spec.linkFor(group.items[i].id)),
        limits: memory.limits,
        key: group.key ?? group.tag,
      })
      selectedRow ??= row
    }
    const holder = spec.groups.findIndex((g) => selected !== undefined && g.items.includes(selected))
    const build = (group: BrowseGroup): HTMLElement => {
      if (table) {
        const rows = Dom.el('div', { class: 'tm-t3-rows' })
        fill(group, rows)
        return rows
      }
      const open = selected ? group.items.includes(selected) : group === spec.groups[0]
      return BrowsePage.group(spec, group, open, memory.open, (box) => fill(group, box))
    }
    const list = Dom.el('nav', { class: 'tm-t3-list tm-scroll-own', 'aria-label': spec.answer.question })
    if (spec.lazy) {
      CappedRows.fill({ into: list, count: spec.groups.length, selected: holder, row: (i) => build(spec.groups[i]), limits: memory.limits, key: 'groups' })
    } else {
      for (const group of spec.groups) list.appendChild(build(group))
    }
    const detail = Dom.el('div', { class: 'tm-t3-detail' })
    if (selected) detail.appendChild(spec.renderDetail(selected.id))
    const next = AnswerHead.next(spec.answer)
    if (next) detail.appendChild(next)
    if (table?.foot) list.appendChild(table.foot)
    const element = table
      ? Dom.el('div', { class: 'tm-t3 tm-t3-table' }, Dom.el('div', { class: 'tm-t3-side' }, table.head, list), detail)
      : Dom.el('div', { class: 'tm-t3' }, list, detail)
    return { element, list, detail, selectedRow }
  }

  private static group(spec: BrowseSpec, group: BrowseGroup, holdsSelected: boolean, opened: Set<string>, fill: (box: HTMLElement) => void): HTMLElement {
    const key = group.key ?? group.tag
    const head = Dom.el('summary', { class: 'tm-t3-head' }, ...(spec.groupHead?.(group) ?? [
      Dom.el('span', { class: `tm-tone-dot ${group.tone}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-t3-tag tm-wrap' }, group.tag),
      Dom.el('span', { class: 'tm-t3-count' }, (group.total ?? group.items.length).toLocaleString('en-US'))]))
    // focusable, so "Show the other n" has somewhere to put the keyboard
    const box = Dom.el('details', spec.lazy ? { class: 'tm-t3-group', tabindex: '-1' } : { class: 'tm-t3-group' }, head)
    const open = holdsSelected || opened.has(key)
    if (open) box.setAttribute('open', '')
    let filled = open || !spec.lazy
    if (filled) fill(box)
    box.addEventListener('toggle', () => {
      if (!(box as HTMLDetailsElement).open) {
        opened.delete(key)
        return
      }
      opened.add(key)
      if (!filled) fill(box)
      filled = true
    })
    return box
  }

  private static row(item: StoryItem, selected: boolean, href: string): HTMLElement {
    return Dom.el('a', { class: selected ? 'tm-t3-item selected' : 'tm-t3-item', href, 'aria-current': String(selected) },
      Dom.el('span', { class: 'tm-t3-meta tm-wrap' }, item.meta),
      Dom.el('span', { class: 'tm-t3-title tm-wrap' }, item.title))
  }
}
