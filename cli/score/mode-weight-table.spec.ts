import { expect, test } from 'bun:test'

import { AXIS_IDS } from './axis-id'
import { ModeWeightTable } from './mode-weight-table'
import { TASK_MODES } from './task-mode'

const order = (w: Record<string, number>) => AXIS_IDS.map((a) => w[a])
const t = new ModeWeightTable()

test('S-02: the four rows', () => {
  expect(order(t.weights('build'))).toEqual([20, 10, 15, 15, 10, 30])
  expect(order(t.weights('fix'))).toEqual([30, 10, 25, 10, 5, 20])
  expect(order(t.weights('research'))).toEqual([25, 10, 20, 25, 20, 0])
  expect(order(t.weights('ops'))).toEqual([30, 30, 10, 10, 10, 10])
  for (const m of TASK_MODES) expect(order(t.weights(m)).reduce((a, b) => a + b, 0)).toBe(100)
})

test('weights returns a copy', () => {
  const w = t.weights('build')
  w.success = 99
  expect(t.weights('build').success).toBe(20)
})

test('effective renormalises', () => {
  const e = t.effective('build', ['autonomy'])!
  expect(e.autonomy).toBe(0)
  expect(order(e).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9)
  expect(e.success).toBeCloseTo((20 * 100) / 90, 9)
})

test('all dropped gives null', () => {
  expect(t.effective('build', [...AXIS_IDS])).toBeNull()
})

test('research quality is 0 and dropping the rest gives null', () => {
  expect(t.weights('research').quality).toBe(0)
  expect(t.effective('research', ['success', 'reliability', 'focus', 'efficiency', 'autonomy'])).toBeNull()
})
