import { expect, test } from 'bun:test'

import { AXIS_IDS } from './axis-id'
import type { MeasureSource } from './measure-source'
import { ScopeMeasurer } from './scope-measurer'
import type { TaskFacts } from './task-facts'
import { task } from './task-facts.fixture'

const lookup = { passed: () => false }
const goals = { verdictsFor: () => null, judgeId: () => null }
function source(tasks: TaskFacts[]): MeasureSource {
  return { tasksInScope: () => tasks, finishedTasks: () => tasks, context: () => ({ medianTokensPerTask: 1000, medianMsPerTask: 60_000 }) }
}
const scope = { kind: 'session', id: 's1' } as const

test('six results in axis order', () => {
  const r = ScopeMeasurer.standard(source([task(), task(), task()]), lookup, goals).measure(scope)
  expect(r.map((x) => x.axis)).toEqual([...AXIS_IDS])
  expect(r.every((x) => x.enough)).toBe(true)
})

test('empty scope gives six not enough', () => {
  const r = ScopeMeasurer.standard(source([]), lookup, goals).measure(scope)
  expect(r).toHaveLength(6)
  expect(r.every((x) => !x.enough && x.raw === null && x.n === 0)).toBe(true)
})

test('evidence refs start with step: and never exceed 20', () => {
  const ev = { failed: Array.from({ length: 50 }, (_, i) => `f${i}`), repeated: [], unfocused: Array.from({ length: 50 }, (_, i) => `u${i}`), prompts: Array.from({ length: 50 }, (_, i) => `p${i}`), permission: [], reverts: ['r'] }
  const t = task({ outcome: 'corrected', steps: 100, failedSteps: 50, unfocusedSteps: 50, corrections: 1, reverts: 1, evidence: ev })
  for (const r of ScopeMeasurer.standard(source([t]), lookup, goals).measure(scope)) {
    expect(r.evidenceRefs.length).toBeLessThanOrEqual(20)
    expect(r.evidenceRefs.every((e) => e.startsWith('step:'))).toBe(true)
    expect(new Set(r.evidenceRefs).size).toBe(r.evidenceRefs.length)
  }
})
