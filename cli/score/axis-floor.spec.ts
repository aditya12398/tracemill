import { expect, test } from 'bun:test'

import { AxisFloor } from './axis-floor'

test('S-05: success floors', () => {
  expect(AxisFloor.ceiling('success', 0.2499)).toBe(40)
  expect(AxisFloor.ceiling('success', 0.25)).toBe(60)
  expect(AxisFloor.ceiling('success', 0.4999)).toBe(60)
  expect(AxisFloor.ceiling('success', 0.5)).toBe(100)
  expect(AxisFloor.ceiling('success', 0)).toBe(40)
})

test('S-05: reliability floors', () => {
  expect(AxisFloor.ceiling('reliability', 0.6999)).toBe(40)
  expect(AxisFloor.ceiling('reliability', 0.7)).toBe(60)
  expect(AxisFloor.ceiling('reliability', 0.8499)).toBe(60)
  expect(AxisFloor.ceiling('reliability', 0.85)).toBe(100)
})

test('other axes have no floor', () => {
  for (const a of ['focus', 'efficiency', 'autonomy', 'quality'] as const) {
    expect(AxisFloor.ceiling(a, 0)).toBe(100)
    expect(AxisFloor.ceiling(a, 1)).toBe(100)
  }
})
