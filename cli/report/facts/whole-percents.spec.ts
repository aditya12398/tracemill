import { expect, test } from 'bun:test'
import { WholePercents } from './whole-percents'

test('whole percents add to exactly 100: the largest remainders get the leftover points', () => {
  const out = WholePercents.of([550, 20, 430])
  expect(out.reduce((a, b) => a + b, 0)).toBe(100)
  expect(out).toEqual([55, 2, 43])
})

test('three equal parts give 34, 33, 33', () => {
  expect(WholePercents.of([1, 1, 1])).toEqual([34, 33, 33])
})

test('nothing to share gives zeros', () => {
  expect(WholePercents.of([0, 0])).toEqual([0, 0])
})
