import { describe, expect, test } from 'bun:test'

import { SignTest } from './sign-test'

describe('SignTest', () => {
  test('exact one-sided binomial tail with fair coins', () => {
    expect(SignTest.p(0, 0)).toBe(1)
    expect(SignTest.p(1, 0)).toBeCloseTo(0.5, 12)
    expect(SignTest.p(8, 0)).toBeCloseTo(1 / 256, 12)
    expect(SignTest.p(5, 5)).toBeCloseTo(0.623046875, 12)
  })

  test('a large sample stays finite and tiny instead of overflowing', () => {
    const p = SignTest.p(1500, 500)
    expect(Number.isFinite(p)).toBe(true)
    expect(p).toBeGreaterThan(0)
    expect(p).toBeLessThan(1e-50)
  })

  test('negative or non-integer input throws', () => {
    expect(() => SignTest.p(-1, 0)).toThrow()
    expect(() => SignTest.p(0, -1)).toThrow()
    expect(() => SignTest.p(1.5, 0)).toThrow()
    expect(() => SignTest.p(0, Number.NaN)).toThrow()
  })
})
