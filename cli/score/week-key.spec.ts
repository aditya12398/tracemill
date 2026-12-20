import { expect, test } from 'bun:test'

import { WeekKey } from './week-key'

test('Monday 00:00:00.000 UTC is its own week; Sunday 23:59:59.999 the week before', () => {
  expect(WeekKey.of(Date.UTC(2026, 11, 21, 0, 0, 0, 0))).toBe('2026-12-21')
  expect(WeekKey.of(Date.UTC(2026, 11, 20, 23, 59, 59, 999))).toBe('2026-12-14')
})

test('a leap day', () => {
  expect(WeekKey.of(Date.UTC(2024, 1, 29, 12))).toBe('2024-02-26')
  expect(WeekKey.of(Date.UTC(2024, 2, 3, 12))).toBe('2024-02-26')
})

test('ts 0 gives 1969-12-29', () => {
  expect(WeekKey.of(0)).toBe('1969-12-29')
})
