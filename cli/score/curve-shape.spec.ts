import { expect, test } from 'bun:test'

import { CurveShape } from './curve-shape'

const at = (raw: number) => CurveShape.at(0.5, 0.8, 0.95, raw)

test('anchors map to 40 / 70 / 90', () => {
  expect(at(0.5)).toBeCloseTo(40, 9)
  expect(at(0.8)).toBeCloseTo(70, 9)
  expect(at(0.95)).toBeCloseTo(90, 9)
})

test('linear between and clamped outside', () => {
  expect(at(0.65)).toBeCloseTo(55, 9)
  expect(at(0.2)).toBeCloseTo(10, 9)
  expect(at(0)).toBe(0)
  expect(at(1.0)).toBeCloseTo(96.667, 3)
  expect(at(1.05)).toBe(100)
})

test('non-finite raw gives 0', () => {
  expect(at(NaN)).toBe(0)
  expect(at(Infinity)).toBe(0)
})

test('spread of a flat history', () => {
  const [a, b, c] = CurveShape.spread(0.9, 0.9, 0.9)
  expect(a).toBeCloseTo(0.85, 10)
  expect(b).toBe(0.9)
  expect(c).toBeCloseTo(0.95, 10)
  expect(CurveShape.at(a, b, c, 0.9)).toBe(70)
})

test('spread leaves wide anchors alone', () => {
  expect(CurveShape.spread(0.5, 0.8, 0.95)).toEqual([0.5, 0.8, 0.95])
})
