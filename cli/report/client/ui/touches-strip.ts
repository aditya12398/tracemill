import { Dom } from '../../../viewer/client/dom'
import { FILES_V093_WORDS as W } from '../words/files-v093-words'

export interface StripCounts {
  path: string
  troubleEvents: number
  touches: number
}

interface Cell {
  counts: StripCounts
  strip: HTMLElement
  bad: HTMLElement
  good: HTMLElement
}

/**
 * Two runs of ticks per file, red for problems and green for touches, on one scale for all rows.
 * The runs stay apart because a problem is not a kind of touch: there can be more problems than touches.
 */
export class TouchesStrip {
  /** 3px of tick and 2px of space */
  private static readonly PITCH = 5
  /** space between the two runs */
  private static readonly GAP = 30
  /** room for the legend over the red run */
  private static readonly MIN_BAD = 190

  private readonly maxBad: number
  private readonly maxTouches: number
  private cells: Cell[] = []

  constructor(files: StripCounts[], private readonly perTick: (touches: number, slots: number) => number) {
    this.maxBad = files.reduce((n, f) => Math.max(n, f.troubleEvents), 0)
    this.maxTouches = files.reduce((n, f) => Math.max(n, f.touches), 0)
  }

  /** an empty strip for one row; `paint` draws the ticks */
  cell(counts: StripCounts): HTMLElement {
    const run = (): HTMLElement => Dom.el('span', { class: 'tm-files-run', 'aria-hidden': 'true' })
    const bad = run()
    const good = run()
    const strip = Dom.el('span', {
      class: 'tm-files-strip',
      role: 'img',
      'aria-label': W.stripLabel(counts.troubleEvents, counts.touches),
    }, bad, good)
    this.cells.push({ counts, strip, bad, good })
    return strip
  }

  /** the drawn width of a row's strip, 0 where there is no layout to read */
  width(): number {
    return (this.cells[0]?.strip as { clientWidth?: number } | undefined)?.clientWidth ?? 0
  }

  /**
   * Draws every row for a strip `width` px wide and puts the tick sizes on `root`. Returns the touches per tick.
   * One tick stands for enough touches that both runs, the gap and the room for the red legend fit: no tick is cut.
   */
  paint(root: HTMLElement, width: number): number {
    // a measured width is rounded, so leave a pixel; the last tick has no 2px of space after it
    const room = width - 1 + 2 - TouchesStrip.GAP
    const floor = Math.min(TouchesStrip.MIN_BAD, (width - 1) * 0.5)
    const fits = (px: number): number => Math.max(1, Math.floor(px / TouchesStrip.PITCH))
    const each = Math.max(
      // one tick spare: each run rounds up on its own
      this.perTick(this.maxBad + this.maxTouches, Math.max(1, fits(room) - 1)),
      this.perTick(this.maxTouches, fits(room - floor)),
    )
    const bad = Math.ceil(this.maxBad / each)
    const good = Math.max(1, Math.ceil(this.maxTouches / each))
    const pitch = Math.min(room / (bad + good), (room - floor) / good)
    // rounded down, so that the sum never passes the width
    const px = (n: number): string => `${Math.floor(n * 100) / 100}px`
    root.setAttribute('style', `--tick-w:${px(Math.max(1, pitch - 2))};--bad-col:${px(Math.max(bad * pitch, floor))}`)
    for (const cell of this.cells) {
      TouchesStrip.fill(cell.bad, Math.ceil(cell.counts.troubleEvents / each), 'bad')
      TouchesStrip.fill(cell.good, Math.ceil(cell.counts.touches / each), 'good')
    }
    return each
  }

  private static fill(run: HTMLElement, ticks: number, tone: 'bad' | 'good'): void {
    Dom.clear(run)
    for (let i = 0; i < ticks; i++) run.appendChild(Dom.el('span', { class: `tm-files-tick ${tone}` }))
  }
}
