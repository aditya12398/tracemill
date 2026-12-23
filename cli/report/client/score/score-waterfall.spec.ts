import { describe, expect, test } from 'bun:test'
import type { AxisId } from '../../../score/axis-id'
import type { AxisScore, ScoreResult } from '../../../score/score-result'
import { makeReportFixture } from '../../fixtures/report-fixture'
import { ScoreWaterfall } from './score-waterfall'

const axis = (id: AxisId, score: number | null, weight: number, dropped: AxisScore['dropped'] = null): AxisScore =>
  ({ ...makeReportFixture().score!.axes[0]!, axis: id, score, weight, dropped })

const scored = (): ScoreResult => ({
  ...makeReportFixture().score!,
  composite: 89.7,
  axes: [
    axis('success', 96.9, 23.529411764705884), axis('reliability', 75.8, 11.764705882352942), axis('focus', 62.1, 17.647058823529413),
    axis('efficiency', 73, 0), axis('autonomy', 100, 11.764705882352942), axis('quality', 100, 35.294117647058826),
  ],
})

describe('ScoreWaterfall', () => {
  test('a drop is weight times the gap to 100, and the drops sum to 100 minus the score', () => {
    const w = ScoreWaterfall.of(scored())!
    expect(w.drops[0]!.points).toBeCloseTo(17.647058823529413 * 37.9 / 100, 6)
    const sum = w.drops.reduce((s, p) => s + p.points, 0)
    expect(Math.abs(sum - (100 - 89.7))).toBeLessThanOrEqual(0.05)
    expect(w.lost).toBe(10.3)
  })

  test('drops run from the biggest to the smallest, and parts that take nothing off are apart', () => {
    const w = ScoreWaterfall.of(scored())!
    expect(w.drops.map((p) => p.axis)).toEqual(['focus', 'reliability', 'success'])
    expect(w.nothing.map((p) => p.axis)).toEqual(['autonomy', 'quality'])
    expect(w.uncounted.map((p) => p.axis)).toEqual(['efficiency'])
  })

  test('a part with no data is set apart and left out of the sum', () => {
    const s = scored()
    s.axes = s.axes.map((a) => a.axis === 'success' ? axis('success', null, 0, 'no-data') : a)
    const w = ScoreWaterfall.of(s)!
    expect(w.missing.map((p) => p.axis)).toEqual(['success'])
    expect(w.drops.map((p) => p.axis)).not.toContain('success')
  })

  test('the scale holds every drop, at any size of loss', () => {
    for (const composite of [99.9, 89.7, 40, 3]) {
      const w = ScoreWaterfall.of({ ...scored(), composite })!
      expect(w.span).toBeGreaterThanOrEqual(Math.min(100, 100 - composite))
      expect(w.span).toBeLessThanOrEqual(100)
      expect(w.ticks[0]).toBe(100)
      expect(w.ticks.length).toBeGreaterThanOrEqual(2)
      expect(w.ticks.length).toBeLessThanOrEqual(5)
    }
  })

  test('no score gives no waterfall', () => {
    expect(ScoreWaterfall.of({ ...scored(), composite: null })).toBeNull()
  })
})
