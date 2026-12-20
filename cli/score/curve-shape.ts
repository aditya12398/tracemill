/** the piecewise-linear map: p10 -> 40, p50 -> 70, p90 -> 90, clamped 0-100 */
export class CurveShape {
  /** caller guarantees p10 < p50 < p90 */
  static at(p10: number, p50: number, p90: number, raw: number): number {
    if (!Number.isFinite(raw)) return 0
    const v = raw <= p50 ? 70 - (30 * (p50 - raw)) / (p50 - p10) : 70 + (20 * (raw - p50)) / (p90 - p50)
    return Math.min(100, Math.max(0, v))
  }

  /** widens a flat history so the anchors stay apart; the shared value then maps to 70 */
  static spread(p10: number, p50: number, p90: number): [number, number, number] {
    const g = Math.max(0.05, 0.05 * Math.abs(p50))
    return [Math.min(p10, p50 - g), p50, Math.max(p90, p50 + g)]
  }
}
