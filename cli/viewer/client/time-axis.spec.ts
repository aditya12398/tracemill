import { describe, expect, test } from 'bun:test'

import { TimeAxis } from './time-axis'

const MIN = 60000

describe('compressed time axis', () => {
  test('a gap longer than 10 minutes is dropped: the next run starts right after the break', () => {
    const axis = new TimeAxis([[0, 10 * MIN], [10 * MIN + 13 * 60 * MIN, 20 * MIN + 13 * 60 * MIN]])
    expect(axis.fraction(0)).toBe(0)
    expect(axis.fraction(10 * MIN)).toBe(0.5)
    expect(axis.fraction(10 * MIN + 13 * 60 * MIN)).toBe(0.5)
    expect(axis.fraction(20 * MIN + 13 * 60 * MIN)).toBe(1)
  })

  test('a break marker sits at each dropped gap', () => {
    const axis = new TimeAxis([[0, MIN], [2 * MIN, 3 * MIN], [100 * MIN, 101 * MIN]])
    expect(axis.breaks()).toEqual([0.75])
  })

  test('a gap of exactly 10 minutes is kept', () => {
    const axis = new TimeAxis([[0, MIN], [11 * MIN, 12 * MIN]])
    expect(axis.breaks()).toEqual([])
    expect(axis.fraction(11 * MIN)).toBeCloseTo(11 / 12, 5)
  })

  test('no runs gives a zero-length axis without dividing by zero', () => {
    expect(new TimeAxis([]).fraction(0)).toBe(0)
    expect(new TimeAxis([]).breaks()).toEqual([])
  })
})
