/** A redraw builds the list anew, so a locked page remembers where the reader was in it. */
export class ListMemory {
  private static readonly kept = new Map<string, { scrollTop: number; open: Set<string> }>()

  static of(key: string): { scrollTop: number; open: Set<string> } {
    let found = ListMemory.kept.get(key)
    if (!found) {
      found = { scrollTop: 0, open: new Set() }
      ListMemory.kept.set(key, found)
    }
    return found
  }

  /** Call once the list is in the page. With nothing remembered, it brings the selected row into the list's view. */
  static follow(key: string, list: HTMLElement, selected: HTMLElement | null): void {
    const memory = ListMemory.of(key)
    if (memory.scrollTop) list.scrollTop = memory.scrollTop
    else if (selected && list.scrollHeight > list.clientHeight && selected.offsetTop + selected.offsetHeight > list.clientHeight) {
      list.scrollTop = selected.offsetTop
    }
    list.addEventListener('scroll', () => { memory.scrollTop = list.scrollTop })
  }
}
