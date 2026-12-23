import { describe, expect, test } from 'bun:test'

import type { ScoreResult } from '../../../score/score-result'
import type { SideFigures } from '../before-after-model'
import { CompareRows, type CompareInput } from './compare-rows'

const figures = (over: Partial<SideFigures> = {}): SideFigures => ({
  tasks: 6, finished: 6, activeMsPerTask: 60_300, outputPerTask: 1500, loopsPerTask: 2, reworkPerTask: 2, stepsPerTask: 5, ...over,
})
const score = (autonomy: number, quality: number): ScoreResult => ({
  axes: [{ axis: 'autonomy', raw: autonomy, score: 50 }, { axis: 'quality', raw: 1, score: quality }],
} as unknown as ScoreResult)
const side = (over: Partial<SideFigures> = {}, s: ScoreResult | null = score(25, 100)): CompareInput => ({ figures: figures(over), score: s })
const row = (a: CompareInput, b: CompareInput, id: string) => CompareRows.of(a, b).find((r) => r.id === id)!

describe('CompareRows', () => {
  test('every metric sits in the group its direction gives', () => {
    const rows = CompareRows.of(side(), side())
    expect(rows.filter((r) => r.group === 'down').map((r) => r.id)).toEqual(['time', 'output', 'loops', 'rework', 'steps', 'lost'])
    expect(rows.filter((r) => r.group === 'up').map((r) => r.id)).toEqual(['finish', 'autonomy', 'quality'])
  })

  test('a lower cost is better, a higher one worse, each percent naming its base', () => {
    expect(row(side(), side({ outputPerTask: 750 }), 'output')).toMatchObject({ verdict: 'better', text: '50% less than A', size: 0.5 })
    expect(row(side(), side({ outputPerTask: 2160 }), 'output')).toMatchObject({ verdict: 'worse', text: '44% more than A' })
    expect(row(side(), side({ finished: 5, tasks: 5 }), 'finish').verdict).toBe('same')
    expect(row(side(), side({ finished: 4, tasks: 5 }), 'finish')).toMatchObject({ verdict: 'worse', text: '20 points below A' })
    expect(row(side(), side({}, score(13, 100)), 'autonomy')).toMatchObject({ verdict: 'worse', text: '48% less than A' })
    expect(row(side(), side({ loopsPerTask: 0 }), 'loops')).toMatchObject({ verdict: 'better', text: 'none left', size: 1 })
  })

  test('within 10% is no clear change, with no bar', () => {
    expect(row(side(), side({ activeMsPerTask: 64_780 }), 'time')).toMatchObject({ aText: '1m 0s', bText: '1m 4s', verdict: 'same', text: 'no clear change', size: 0 })
  })

  test('a metric missing on one side reads not measured and counts as such', () => {
    const rows = CompareRows.of(side(), side({ outputPerTask: 0 }, null))
    const output = rows.find((r) => r.id === 'output')!
    expect(output).toMatchObject({ aText: '1,500', bText: 'not measured', verdict: 'missing', text: 'not measured' })
    // tokens lost, tokens per task, autonomy and quality
    expect(CompareRows.tally(rows).missing).toBe(4)
  })

  test('a change on 9 events is faint and left out of better and worse', () => {
    // 1.0 and 0.5 repeated failing steps a task over 6 tasks: 6 + 3 events
    const thin = CompareRows.of(side({ loopsPerTask: 1 }), side({ loopsPerTask: 0.5 }))
    expect(thin.find((r) => r.id === 'loops')).toMatchObject({ thin: true, verdict: 'better' })
    expect(CompareRows.tally(thin)).toMatchObject({ better: 0, worse: 0, thin: 1 })
    const solid = CompareRows.of(side({ loopsPerTask: 7 / 6 }), side({ loopsPerTask: 0.5 }))
    expect(CompareRows.tally(solid)).toMatchObject({ better: 1, thin: 0 })
  })

  test('the answer line names only the changes that rest on enough events', () => {
    const rows = CompareRows.of(side({ loopsPerTask: 1 }), side({ loopsPerTask: 0, outputPerTask: 2160, tasks: 5, finished: 4 }))
    expect(CompareRows.answer(rows, 'Languages', 'Cart')).toBe('Cart used more tokens and finished less than Languages.')
    expect(CompareRows.answer(CompareRows.of(side(), side()), 'A1', 'B1')).toBe('No clear difference between A1 and B1.')
  })
})
