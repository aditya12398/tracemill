/** Whole-number percents of a total that add up to exactly 100: largest-remainder rounding, ties to the earlier part. */
export class WholePercents {
  static of(parts: readonly number[]): number[] {
    const sum = parts.reduce((a, b) => a + Math.max(0, b), 0)
    if (sum <= 0) return parts.map(() => 0)
    const exact = parts.map((p) => (Math.max(0, p) / sum) * 100)
    const out = exact.map(Math.floor)
    let left = 100 - out.reduce((a, b) => a + b, 0)
    const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i)
    for (const { i } of order) {
      if (left <= 0) break
      out[i]! += 1
      left -= 1
    }
    return out
  }
}
