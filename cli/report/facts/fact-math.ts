/** The one place figures are rounded, so every page shows the same number for the same fact. */
export class FactMath {
  /** a whole-number percent; null when there is nothing to divide by */
  static pct(part: number, total: number): number | null {
    if (!(total > 0)) return null
    return Math.round((part / total) * 100)
  }

  /** a whole-number percent from a 0..1 share */
  static share(ratio: number): number {
    return Math.round(ratio * 100)
  }
}
