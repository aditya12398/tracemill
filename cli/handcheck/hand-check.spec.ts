import { describe, expect, test } from 'bun:test'

import { HandCheck } from './hand-check'
import type { SampleItem } from './hand-check-types'

/** 30 items; the first `right` have predicted === expected */
const items = (right: number): SampleItem[] =>
  Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, text: `t${i}`, predicted: i < right ? 'yes' : 'no', expected: 'yes' }))

describe('HandCheck', () => {
  test('wilsonLower matches the worked values for n = 30', () => {
    expect(Math.abs(HandCheck.wilsonLower(30, 30) - 0.8865)).toBeLessThan(0.001)
    expect(Math.abs(HandCheck.wilsonLower(29, 30) - 0.8333)).toBeLessThan(0.001)
    expect(Math.abs(HandCheck.wilsonLower(28, 30) - 0.7868)).toBeLessThan(0.001)
    expect(Math.abs(HandCheck.wilsonLower(27, 30) - 0.7438)).toBeLessThan(0.001)
    expect(HandCheck.wilsonLower(0, 30)).toBeGreaterThanOrEqual(0)
    expect(HandCheck.wilsonLower(0, 30)).toBeLessThan(1e-9)
  })

  test('wilsonLower throws on impossible counts', () => {
    expect(() => HandCheck.wilsonLower(31, 30)).toThrow('wilson: need 0 <= correct <= n and n > 0')
    expect(() => HandCheck.wilsonLower(1, 0)).toThrow('wilson: need 0 <= correct <= n and n > 0')
  })

  test('needed(30) is 29', () => {
    expect(HandCheck.needed(30)).toBe(29)
  })

  test('29 right passes, 28 and 27 right are low confidence', () => {
    const pass = new HandCheck().evaluate('loop', items(29), null, 1)
    expect(pass.verdict).toBe('pass')
    expect(Math.abs(pass.precision - 0.9667)).toBeLessThan(0.001)
    expect(pass.n).toBe(30)
    expect(pass.correct).toBe(29)
    expect(pass.z).toBe(1.96)
    expect(new HandCheck().evaluate('loop', items(28), null, 1).verdict).toBe('low_confidence')
    expect(new HandCheck().evaluate('loop', items(27), null, 1).verdict).toBe('low_confidence')
  })

  test('outputs map overrides predicted by id', () => {
    const outputs = new Map(items(30).map((item) => [item.id, 'yes'] as [string, string]))
    const result = new HandCheck().evaluate('loop', items(0), outputs, 1)
    expect(result.correct).toBe(30)
    expect(result.verdict).toBe('pass')
  })

  test('rejects wrong item count, blank expected and duplicate ids', () => {
    expect(() => new HandCheck().evaluate('loop', items(29).slice(0, 29), null, 1)).toThrow('sample must hold 30 items (got 29)')
    const blank = items(30)
    blank[0] = { ...blank[0], expected: '  ' }
    expect(() => new HandCheck().evaluate('loop', blank, null, 1)).toThrow('unlabelled items: 1 of 30')
    const dup = items(30)
    dup[1] = { ...dup[1], id: 's0' }
    expect(() => new HandCheck().evaluate('loop', dup, null, 1)).toThrow()
  })

  test('expected none and predicted none count as right', () => {
    const set = items(30).map((item) => ({ ...item, predicted: 'none', expected: 'none' }))
    expect(new HandCheck().evaluate('loop', set, null, 1).correct).toBe(30)
  })
})
