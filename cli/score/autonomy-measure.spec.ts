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

test('a scope pools its counts: all steps over all step-ins, so a short task with no step-in does not pull the figure down', () => {
  // 4 short tasks with no step-in and 1 task with 2 step-ins: 5+5+5+5+20 = 40 steps over 2 step-ins = 20
  const tasks = [task({ steps: 5 }), task({ steps: 5 }), task({ steps: 5 }), task({ steps: 5 }), task({ steps: 20, corrections: 1, questions: 1 })]
  const r = m.measure(tasks, ctx)
  expect(r.raw).toBe(20)
  expect(r.n).toBe(5)
})

test('a scope with no step-in at all is capped at 100 steps per step-in', () => {
  expect(m.measure([task({ steps: 5 }), task({ steps: 7 })], ctx).raw).toBe(12)
  expect(m.measure([task({ steps: 80 }), task({ steps: 70 })], ctx).raw).toBe(100)
})
