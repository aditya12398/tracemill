import { Router } from './router'

/** Keeps a clicked event row where it was on screen while the page is drawn again. */
export class ScrollAnchor {
  private constructor(private readonly eventId: string, private readonly top: number) {}

  /** null when the page shows no row for this event */
  static capture(root: HTMLElement, eventId: string): ScrollAnchor | null {
    const row = ScrollAnchor.row(root, eventId)
    return row ? new ScrollAnchor(eventId, row.getBoundingClientRect().top) : null
  }

  restore(root: HTMLElement): void {
    const row = ScrollAnchor.row(root, this.eventId)
    const scroller = root.querySelector('.graph')
    if (row && scroller) scroller.scrollTop += row.getBoundingClientRect().top - this.top
  }

  private static row(root: HTMLElement, eventId: string): Element | undefined {
    if (typeof root.querySelectorAll !== 'function') return undefined
    return [...root.querySelectorAll('.tl-row')].find((r) => Router.parse(r.getAttribute('href') ?? '').event === eventId)
  }
}
