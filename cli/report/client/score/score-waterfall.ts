import { AXIS_LABELS, type AxisId } from '../../../score/axis-id'
import type { AxisScore, ScoreResult } from '../../../score/score-result'

export interface WaterfallPart {
  axis: AxisId
  label: string
  score: number | null
  /** percent of the score */
  weight: number
  /** what it takes off: weight × (100 − score) / 100, unrounded */
  points: number
  source: AxisScore
  /** why it is not measured, when the logs or the scorer say so */
  reason: string | null
}

export interface Waterfall {
  score: number
  /** 100 − score, one decimal */
  lost: number
  /** parts that take something off, biggest first */
  drops: WaterfallPart[]
  nothing: WaterfallPart[]
  /** not measured: left out of the sum */
  missing: WaterfallPart[]
  unused: WaterfallPart[]
  /** measured, but with no weight */
  uncounted: WaterfallPart[]
  /** points the score still takes off for parts that are not measured (a fixed floor value) */
  held: number
  /** how many points the chart is wide, from 100 down */
  span: number
  ticks: number[]
}

/** The score as 100 minus one drop per part, from the scorer's own result. */
export class ScoreWaterfall {
  /** under this a drop reads 0.0, so it is said to take nothing off */
  private static readonly SHOWN = 0.05
  private static readonly TICK_STEPS = [0.5, 1, 2, 5, 10, 25, 50]

  static of(result: ScoreResult, reasonOf: (axis: AxisScore) => string | null = () => null): Waterfall | null {
    if (result.composite === null) return null
    const parts = result.axes.map((source): WaterfallPart => ({
      axis: source.axis,
      label: AXIS_LABELS[source.axis],
      score: source.score,
      weight: source.weight,
      points: source.score === null ? 0 : source.weight * (100 - source.score) / 100,
      source,
      reason: reasonOf(source),
    }))
    const unmeasured = (p: WaterfallPart): boolean => p.source.dropped === 'no-data' || (p.source.dropped === null && p.reason !== null)
    const counted = parts.filter((p) => !unmeasured(p) && p.source.dropped === null && p.weight > 0)
    const drops = counted.filter((p) => p.points >= ScoreWaterfall.SHOWN).sort((a, b) => b.points - a.points)
    const lost = Math.round((100 - result.composite) * 10) / 10
    const span = Math.min(100, Math.max(2, lost * 1.07))
    return {
      score: result.composite,
      lost,
      drops,
      nothing: counted.filter((p) => p.points < ScoreWaterfall.SHOWN),
      missing: parts.filter(unmeasured),
      held: parts.filter((p) => unmeasured(p) && p.weight > 0).reduce((sum, p) => sum + p.points, 0),
      unused: parts.filter((p) => p.source.dropped === 'not-in-mode'),
      uncounted: parts.filter((p) => !unmeasured(p) && p.source.dropped === null && p.weight <= 0),
      span,
      ticks: ScoreWaterfall.ticks(span),
    }
  }

  private static ticks(span: number): number[] {
    const step = ScoreWaterfall.TICK_STEPS.find((s) => span / s <= 3) ?? 50
    return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => 100 - i * step)
  }
}
