import { expect, test } from 'bun:test'

import { AutonomyMeasure } from './autonomy-measure'
import { task } from './task-facts.fixture'

const ctx = { medianTokensPerTask: null, medianMsPerTask: null }
const lookup = (...ok: string[]) => ({ passed: (d: string) => ok.includes(d) })
const m = new AutonomyMeasure(lookup())

test('50 steps, 5 interventions gives 10', () => {
  expect(m.taskValue(task({ steps: 50, corrections: 2, permissionPrompts: 2, questions: 1 }), ctx)).toBe(10)
})

test('0 interventions: steps up to 100, then capped', () => {
  expect(m.taskValue(task({ steps: 100 }), ctx)).toBe(100)
  expect(m.taskValue(task({ steps: 101 }), ctx)).toBe(100)
})

test('no signals recorded gives null and the scope is not enough (S-07)', () => {
  const t = task({ signalsRecorded: false })
  expect(m.taskValue(t, ctx)).toBeNull()
  const r = m.measure([t, task({ signalsRecorded: false })], ctx)
  expect(r.enough).toBe(false)
  expect(r.raw).toBeNull()
  expect(m.taskValue(task({ steps: 0 }), ctx)).toBeNull()
})

test('trust checked when the correction detector passed', () => {
  expect(new AutonomyMeasure(lookup('correction')).measure([task()], ctx).trust).toBe('checked')
  expect(m.measure([task()], ctx).trust).toBe('counted')
})

test('evidence: prompts then permission', () => {
  const t = task({ steps: 5, evidence: { failed: [], repeated: [], unfocused: [], prompts: ['p1'], permission: ['q1'], reverts: [] } })
  expect(m.measure([t], ctx).evidenceRefs).toEqual(['step:p1', 'step:q1'])
})
