import { expect, test } from 'bun:test'

import { Percentile } from './percentile'

test('even count interpolates', () => {
  expect(Percentile.of([1, 2, 3, 4], 0.5)).toBe(2.5)
  expect(Percentile.of([1, 2, 3, 4], 0.1)).toBeCloseTo(1.3, 10)
})

test('one value returns itself', () => {
  expect(Percentile.of([7], 0.1)).toBe(7)
  expect(Percentile.of([7], 0.9)).toBe(7)
})

test('empty throws', () => {
  expect(() => Percentile.of([], 0.5)).toThrow('percentile of nothing')
})

test('21 values 1..21', () => {
  const v = Array.from({ length: 21 }, (_, i) => i + 1)
  expect(Percentile.of(v, 0.1)).toBeCloseTo(3, 10)
  expect(Percentile.of(v, 0.5)).toBeCloseTo(11, 10)
  expect(Percentile.of(v, 0.9)).toBeCloseTo(19, 10)
})
