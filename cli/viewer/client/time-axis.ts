const GAP_MAX = 10 * 60000

/**
 * Busy blocks of run time on one axis. A gap longer than GAP_MAX between runs is dropped, so a
 * 13-hour day with one long pause does not leave the runs as slivers.
 */
export class TimeAxis {
  private readonly blocks: [number, number][] = []
  private readonly total: number

  constructor(intervals: [number, number][]) {
    const sorted = [...intervals].sort((a, b) => a[0] - b[0])
    for (const [s, e] of sorted) {
      const last = this.blocks[this.blocks.length - 1]
      if (last !== undefined && s - last[1] <= GAP_MAX) last[1] = Math.max(last[1], e)
      else this.blocks.push([s, e])
    }
    this.total = this.blocks.reduce((sum, [s, e]) => sum + (e - s), 0)
  }

  /** where a time sits on the compressed axis, 0 to 1 */
  fraction(t: number): number {
    if (this.total === 0) return 0
    let before = 0
    for (const [s, e] of this.blocks) {
      if (t <= s) break
      if (t <= e) return (before + (t - s)) / this.total
      before += e - s
    }
    return before / this.total
  }

  /** the axis positions where a dropped gap was */
  breaks(): number[] {
    const out: number[] = []
    let before = 0
    for (let i = 0; i < this.blocks.length - 1; i++) {
      before += this.blocks[i][1] - this.blocks[i][0]
      out.push(before / this.total)
    }
    return out
  }
}
