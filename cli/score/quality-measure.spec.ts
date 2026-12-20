import { expect, test } from 'bun:test'

import type { GoalCheckSource } from './goal-check-source'
import { QualityMeasure } from './quality-measure'
import { task } from './task-facts.fixture'

const ctx = { medianTokensPerTask: null, medianMsPerTask: null }
const none: GoalCheckSource = { verdictsFor: () => null, judgeId: () => null }
const judged = (v: { yes: number; no: number; unsure: number } | null, id: string | null = 'claude-1'): GoalCheckSource => ({ verdictsFor: () => v, judgeId: () => id })
const m = new QualityMeasure(none)

test('counted values', () => {
  expect(m.taskValue(task(), ctx)).toBe(1)
  expect(m.taskValue(task({ corrections: 2 }), ctx)).toBeCloseTo(0.6, 10)
  expect(m.taskValue(task({ reverts: 1 }), ctx)).toBeCloseTo(0.7, 10)
  expect(m.taskValue(task({ finalTests: 'fail' }), ctx)).toBeCloseTo(0.7, 10)
  expect(m.taskValue(task({ corrections: 1, reverts: 1, finalTests: 'fail' }), ctx)).toBe(0)
})

test('nothing to judge gives null', () => {
  expect(m.taskValue(task({ outcome: 'none', finalTests: 'none' }), ctx)).toBeNull()
  expect(m.taskValue(task({ outcome: 'none', finalTests: 'pass' }), ctx)).toBe(1)
})

test('fewer than 3 yes+no verdicts are ignored', () => {
  const q = new QualityMeasure(judged({ yes: 2, no: 0, unsure: 9 }))
  const r = q.measure([task()], ctx)
  expect(q.taskValue(task({ corrections: 1 }), ctx)).toBeCloseTo(0.6, 10)
  expect(r.trust).toBe('counted')
  expect(r.judgeId).toBeNull()
})

test('3 yes, 1 no, 5 unsure blends 0.7 counted + 0.3 * 0.75; ai-judged with the judge id', () => {
  const q = new QualityMeasure(judged({ yes: 3, no: 1, unsure: 5 }))
  const t = task({ corrections: 2 })
  expect(q.taskValue(t, ctx)).toBeCloseTo(0.7 * 0.6 + 0.3 * 0.75, 10)
  const r = q.measure([t], ctx)
  expect(r.trust).toBe('ai-judged')
  expect(r.judgeId).toBe('claude-1')
})

test('verdictsFor null keeps counted; judge id null keeps counted', () => {
  expect(new QualityMeasure(judged(null)).measure([task()], ctx).trust).toBe('counted')
  const r = new QualityMeasure(judged({ yes: 4, no: 0, unsure: 0 }, null)).measure([task()], ctx)
  expect(r.trust).toBe('counted')
  expect(r.judgeId).toBeNull()
})

test('evidence: prompts then reverts', () => {
  const t = task({ corrections: 1, evidence: { failed: [], repeated: [], unfocused: [], prompts: ['p'], permission: [], reverts: ['r'] } })
  expect(m.measure([t], ctx).evidenceRefs).toEqual(['step:p', 'step:r'])
})
