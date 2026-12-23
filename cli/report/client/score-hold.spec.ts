import { describe, expect, test } from 'bun:test'
import { ScoreHold } from './score-hold'
import { GradeHold } from './grade-hold'

const ax = (axis: string, score: number | null, weight: number) => ({ axis, score, weight, raw: null, trust: 'counted', n: 10, floorApplied: false, dropped: null, evidenceRefs: [], judgeId: null }) as any
const score = (axes: any[], composite: number, grade: string) => ({ axes, composite, grade }) as any

describe('ScoreHold', () => {
  test('an area with no weight is never the one holding you back, even when it is lowest', () => {
    const s = score([ax('success', 86, 24), ax('efficiency', 75, 0), ax('autonomy', 78, 12), ax('quality', 97, 35)], 88, 'A')
    expect(ScoreHold.weakest(s, [])?.axis).toBe('autonomy')
  })

  test('says nothing holds you back when every counted area is good and the grade is not held', () => {
    const s = score([ax('success', 86, 24), ax('efficiency', 75, 0), ax('autonomy', 78, 12), ax('quality', 97, 35)], 88, 'A')
    expect(ScoreHold.holding(s, [])).toBeNull()
  })

  test('an area under 70 holds you back, and the grade hold names the same area', () => {
    const s = score([ax('success', 86, 24), ax('autonomy', 32, 12), ax('quality', 97, 35)], 83, 'C')
    expect(ScoreHold.holding(s, [])?.axis).toBe('autonomy')
    expect(GradeHold.by(83, 'C', s.axes)).toContain('Autonomy')
  })

  test('the article fits the grade: an A, an E, a B', () => {
    expect([ScoreHold.withArticle('A'), ScoreHold.withArticle('E'), ScoreHold.withArticle('B'), ScoreHold.withArticle('F')]).toEqual(['an A', 'an E', 'a B', 'an F'])
  })
})
