import { expect, test } from 'bun:test'

import { ReliabilityMeasure } from './reliability-measure'
import { task } from './task-facts.fixture'

const ctx = { medianTokensPerTask: null, medianMsPerTask: null }
const m = new ReliabilityMeasure()

test('10 steps, 1 failed, 1 repeated gives 0.8', () => {
  expect(m.taskValue(task({ steps: 10, failedSteps: 1, repeatedSteps: 1 }), ctx)).toBeCloseTo(0.8, 10)
})

test('0 steps gives null', () => {
  expect(m.taskValue(task({ steps: 0 }), ctx)).toBeNull()
  expect(m.measure([task({ steps: 0 })], ctx).enough).toBe(false)
})

test('failed greater than steps gives 0, negatives and NaN do not throw', () => {
  expect(m.taskValue(task({ steps: 3, failedSteps: 9 }), ctx)).toBe(0)
  expect(m.taskValue(task({ steps: 3, failedSteps: -5 }), ctx)).toBe(1)
  expect(m.taskValue(task({ steps: Number.NaN }), ctx)).toBeNull()
})

test('evidence lists failed before repeated, worst task first, max 20', () => {
  const bad = task({ steps: 4, failedSteps: 2, repeatedSteps: 1, evidence: { failed: ['f1', 'f2'], repeated: ['r1'], unfocused: [], prompts: [], permission: [], reverts: [] } })
  const ok = task({ evidence: { failed: ['x'], repeated: [], unfocused: [], prompts: [], permission: [], reverts: [] } })
  expect(m.measure([ok, bad], ctx).evidenceRefs).toEqual(['step:f1', 'step:f2', 'step:r1', 'step:x'])
  const many = task({ steps: 100, failedSteps: 30, evidence: { failed: Array.from({ length: 30 }, (_, i) => `f${i}`), repeated: [], unfocused: [], prompts: [], permission: [], reverts: [] } })
  expect(m.measure([many], ctx).evidenceRefs).toHaveLength(20)
})
