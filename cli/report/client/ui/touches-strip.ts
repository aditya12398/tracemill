import { Dom } from '../../../viewer/client/dom'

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
  private static readonly MIN_SLOTS = 40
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
      'aria-label': `${counts.troubleEvents} problems, ${counts.touches} touches`,
    }, bad, good)
    this.cells.push({ counts, strip, bad, good })
    return strip
  }

  /** the drawn width of a row's strip, 0 where there is no layout to read */
  width(): number {
    return (this.cells[0]?.strip as { clientWidth?: number } | undefined)?.clientWidth ?? 0
  }

  /** Draws every row for a strip `width` px wide and puts the tick sizes on `root`. Returns the touches per tick. */
  paint(root: HTMLElement, width: number): number {
    const slots = Math.max(TouchesStrip.MIN_SLOTS, Math.floor(width / TouchesStrip.PITCH))
    // one slot spare: each run rounds up on its own
    const each = this.perTick(this.maxBad + this.maxTouches, slots - 1)
    const bad = Math.ceil(this.maxBad / each)
    const good = Math.max(1, Math.ceil(this.maxTouches / each))
    const floor = Math.min(TouchesStrip.MIN_BAD, width * 0.5)
    const pitch = Math.min((width - TouchesStrip.GAP) / (bad + good), (width - TouchesStrip.GAP - floor) / good)
    const px = (n: number): string => `${Math.round(n * 100) / 100}px`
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
