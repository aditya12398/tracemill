import { expect, test } from 'bun:test'

import { FixedGradeRule } from './fixed-grade-rule'

const g = (c: number, min: number) => new FixedGradeRule().grade(c, [min, 100])

test('S-03 boundaries', () => {
  expect(g(84.9, 70)).toBe('B')
  expect(g(85, 60)).toBe('A')
  expect(g(85, 59)).toBe('B')
  expect(g(85, 49)).toBe('C')
  expect(g(70, 50)).toBe('B')
  expect(g(70, 49)).toBe('C')
  expect(g(69.9, 100)).toBe('C')
  expect(g(55, 100)).toBe('C')
  expect(g(54.9, 100)).toBe('D')
  expect(g(40, 100)).toBe('D')
  expect(g(39.9, 100)).toBe('E')
  expect(g(100, 59.9)).toBe('B')
})

test('floor boundaries 60 and 50 and 49.9', () => {
  expect(g(90, 60)).toBe('A')
  expect(g(90, 59.9)).toBe('B')
  expect(g(90, 50)).toBe('B')
  expect(g(90, 49.9)).toBe('C')
})

test('empty axis scores: min is Infinity', () => {
  expect(new FixedGradeRule().grade(85, [])).toBe('A')
})
