import { expect, test } from 'bun:test'

import { EfficiencyMeasure } from './efficiency-measure'
import { task } from './task-facts.fixture'

const ctx = { medianTokensPerTask: 1000, medianMsPerTask: 60_000 }
const m = new EfficiencyMeasure()

test('a task at the median gives 1; half gives 2; far below caps at 4', () => {
  expect(m.taskValue(task({ tokens: 1000, durationMs: 60_000 }), ctx)).toBe(1)
  expect(m.taskValue(task({ tokens: 500, durationMs: 30_000 }), ctx)).toBe(2)
  expect(m.taskValue(task({ tokens: 100, durationMs: 1000 }), ctx)).toBe(4)
})

test('null or zero medians give no value and not enough', () => {
  const t = task()
  expect(m.taskValue(t, { medianTokensPerTask: null, medianMsPerTask: null })).toBeNull()
  expect(m.taskValue(t, { medianTokensPerTask: 0, medianMsPerTask: 5 })).toBeNull()
  expect(m.measure([t], { medianTokensPerTask: null, medianMsPerTask: 5 }).enough).toBe(false)
})

test('a task with 0 tokens and 0 ms gives null', () => {
  expect(m.taskValue(task({ tokens: 0, durationMs: 0 }), ctx)).toBeNull()
})

test('evidence is the last step; trust counted', () => {
  const r = m.measure([task({ lastStepId: 'L' })], ctx)
  expect(r.evidenceRefs).toEqual(['step:L'])
  expect(r.trust).toBe('counted')
})
