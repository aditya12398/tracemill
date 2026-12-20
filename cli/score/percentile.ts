/** percentile by linear interpolation between neighbours (type 7) */
export class Percentile {
  static of(sortedAscending: number[], p: number): number {
    const n = sortedAscending.length
    if (n === 0) throw new Error('percentile of nothing')
    const pos = (n - 1) * p
    const lo = Math.floor(pos)
    const hi = Math.min(lo + 1, n - 1)
    return sortedAscending[lo] + (sortedAscending[hi] - sortedAscending[lo]) * (pos - lo)
  }
}
