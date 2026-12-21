import { expect, test } from 'bun:test'

import { AXIS_IDS, type AxisId } from './axis-id'
import { DefaultCurve } from './default-curve'
import { OwnHistoryCurve } from './own-history-curve'

function samples(n: number, over: Partial<Record<AxisId, number[]>> = {}): Record<AxisId, number[]> {
  const base = Array.from({ length: n }, (_, i) => i + 1)
  const out = {} as Record<AxisId, number[]>
  for (const a of AXIS_IDS) out[a] = over[a] ?? [...base]
  return out
}

test('S-04: own anchors map median 70, p10 40, p90 90', () => {
  const c = new OwnHistoryCurve('all', samples(21), 21)
  expect(c.kind).toBe('own')
  expect(c.mode).toBe('all')
  expect(c.map('success', 11)).toBeCloseTo(70, 9)
  expect(c.map('success', 3)).toBeCloseTo(40, 9)
  expect(c.map('success', 19)).toBeCloseTo(90, 9)
})

test('an axis with 4 values uses the default anchors', () => {
  const c = new OwnHistoryCurve('all', samples(21, { focus: [1, 2, 3, 4] }), 21)
  const [, p50] = DefaultCurve.anchors('focus')
  expect(c.map('focus', p50)).toBeCloseTo(70, 9)
  expect(c.map('success', 11)).toBeCloseTo(70, 9)
})

test('exactly 5 values uses own history', () => {
  const c = new OwnHistoryCurve('all', samples(21, { focus: [10, 20, 30, 40, 50] }), 21)
  expect(c.map('focus', 30)).toBeCloseTo(70, 9)
})

test('version string is deterministic and sensitive', () => {
  const a = new OwnHistoryCurve('all', samples(21), 21)
  const b = new OwnHistoryCurve('all', samples(21), 21)
  expect(a.version).toMatch(/^own-1:all:21:[0-9a-f]{8}$/)
  expect(a.version).toBe(b.version)
  const changed = samples(21)
  changed.success[10] = 12
  expect(new OwnHistoryCurve('all', changed, 21).version).not.toBe(a.version)
})

test('mode appears in version', () => {
  expect(new OwnHistoryCurve('fix', samples(21), 21).version).toMatch(/^own-1:fix:21:/)
})

test('NaN values are filtered', () => {
  const s = samples(21)
  s.success = [...s.success, NaN, Infinity]
  const c = new OwnHistoryCurve('all', s, 21)
  expect(c.map('success', 11)).toBeCloseTo(70, 9)
})

test('flat history maps the shared value to 70', () => {
  const flat = Array.from({ length: 30 }, () => 0.9)
  const c = new OwnHistoryCurve('all', samples(30, { success: flat }), 30)
  expect(c.map('success', 0.9)).toBe(70)
})

test('all-1.0 unit-bounded axis falls back to default anchors instead of crushing 0.83 to 0', () => {
  const ones = Array.from({ length: 21 }, () => 1)
  const c = new OwnHistoryCurve('research', samples(21, { success: ones, quality: ones }), 21)
  expect(c.map('success', 0.833)).toBeGreaterThan(80)
  expect(c.map('success', 1)).toBe(100)
  expect(c.map('quality', 0.85)).toBeGreaterThan(75)
})

test('snapshot has six rows with n', () => {
  const rows = new OwnHistoryCurve('all', samples(21, { focus: [1, 2] }), 21).snapshot()
  expect(rows).toHaveLength(6)
  expect(rows.map((r) => r.axis)).toEqual([...AXIS_IDS])
  expect(rows.find((r) => r.axis === 'focus')!.n).toBe(2)
  expect(rows.find((r) => r.axis === 'success')).toMatchObject({ mode: 'all', p10: 3, p50: 11, p90: 19, n: 21 })
})

test('100,000 values build in under 1 s', () => {
  const big = Array.from({ length: 100_000 }, (_, i) => (i * 7919) % 100_000)
  const t = Date.now()
  new OwnHistoryCurve('all', samples(1, { success: big }), 100_000)
  expect(Date.now() - t).toBeLessThan(1000)
})
