import type { AxisId } from '../../score/axis-id'
import type { ScoreResult } from '../../score/score-result'

const MIN_SESSIONS_FOR_USUAL = 3

/** Your usual for one area: the median of its score over past sessions. */
export class ScoreUsual {
  static forAxis(sessions: Record<string, ScoreResult | null>, axis: AxisId): number | null {
    const values: number[] = []
    for (const score of Object.values(sessions)) {
      const v = score?.axes.find((a) => a.axis === axis)?.score
      if (v !== null && v !== undefined) values.push(v)
    }
    if (values.length < MIN_SESSIONS_FOR_USUAL) return null
    values.sort((a, b) => a - b)
    const mid = Math.floor(values.length / 2)
    return values.length % 2 === 0 ? (values[mid - 1] + values[mid]) / 2 : values[mid]
  }
}
