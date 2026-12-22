import { describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../fixtures/report-fixture'
import type { ScoreResult } from '../../score/score-result'
import { ScoreUsual } from './score-usual'

function withSuccess(base: ScoreResult, value: number | null): ScoreResult {
  return {
    ...base,
    axes: base.axes.map((a) => a.axis === 'success' ? { ...a, score: value } : a),
  }
}

describe('ScoreUsual', () => {
  const base = makeReportFixture().score!

  test('median of the axis score over past sessions', () => {
    const sessions: Record<string, ScoreResult | null> = {
      a: withSuccess(base, 60),
      b: withSuccess(base, 70),
      c: withSuccess(base, 80),
    }
    expect(ScoreUsual.forAxis(sessions, 'success')).toBe(70)
  })

  test('two sessions with a score gives null', () => {
    const sessions: Record<string, ScoreResult | null> = {
      a: withSuccess(base, 60),
      b: withSuccess(base, 80),
    }
    expect(ScoreUsual.forAxis(sessions, 'success')).toBeNull()
  })

  test('null sessions and null axis scores are skipped', () => {
    const sessions: Record<string, ScoreResult | null> = {
      a: withSuccess(base, 60),
      b: null,
      c: withSuccess(base, null),
      d: withSuccess(base, 70),
      e: withSuccess(base, 80),
    }
    expect(ScoreUsual.forAxis(sessions, 'success')).toBe(70)
  })
})
