import { ReportRouter } from '../../report-router'

interface Remembered {
  scrollTop: number
  open: Set<string>
  /** rows asked for, per group */
  limits: Map<string, number>
}

/** A redraw builds the list anew, so a locked page remembers where the reader was in it. */
export class ListMemory {
  private static readonly kept = new Map<string, Remembered>()

  /** One memory for each page: the route's tab and section. */
  static key(): string {
    const route = ReportRouter.parse(typeof location === 'undefined' ? '' : location.hash)
    return `${route.tab}/${route.section}`
  }

  static of(key: string): Remembered {
    let found = ListMemory.kept.get(key)
    if (!found) {
      found = { scrollTop: 0, open: new Set(), limits: new Map() }
      ListMemory.kept.set(key, found)
    }
    return found
  }

  static clear(): void {
    ListMemory.kept.clear()
  }

  /** Call once the list is in the page: restores the scroll, then makes sure the selected row is in view. */
  static follow(key: string, list: HTMLElement, selected: HTMLElement | null): void {
    const memory = ListMemory.of(key)
    if (memory.scrollTop) list.scrollTop = memory.scrollTop
    if (selected && list.scrollHeight > list.clientHeight) {
      const top = selected.offsetTop
      const at = list.scrollTop || 0
      if (top < at || top + selected.offsetHeight > at + list.clientHeight) {
        list.scrollTop = top
        memory.scrollTop = top
      }
    }
    list.addEventListener('scroll', () => { memory.scrollTop = list.scrollTop })
  }
}
