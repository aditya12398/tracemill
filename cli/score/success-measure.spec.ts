import { expect, test } from 'bun:test'

import { SuccessMeasure } from './success-measure'
import { task } from './task-facts.fixture'

const ctx = { medianTokensPerTask: null, medianMsPerTask: null }
const m = new SuccessMeasure()

test('committed gives 1; corrected, failing and none give 0', () => {
  expect(m.taskValue(task({ outcome: 'committed' }), ctx)).toBe(1)
  for (const outcome of ['corrected', 'failing', 'none'] as const) expect(m.taskValue(task({ outcome }), ctx)).toBe(0)
})

test('three tasks 1, 1, 0 give raw 0.667, counted, enough', () => {
  const r = m.measure([task(), task(), task({ outcome: 'failing' })], ctx)
  expect(r.axis).toBe('success')
  expect(r.raw).toBeCloseTo(0.6667, 3)
  expect(r.n).toBe(3)
  expect(r.trust).toBe('counted')
  expect(r.enough).toBe(true)
  expect(r.judgeId).toBeNull()
})

test('unfinished tasks are ignored', () => {
  const r = m.measure([task(), task({ finished: false, outcome: 'failing' })], ctx)
  expect(r.raw).toBe(1)
  expect(r.n).toBe(1)
})

test('evidence points to the failing task last step', () => {
  const bad = task({ outcome: 'corrected', lastStepId: 'bad-last' })
  expect(m.measure([task(), bad], ctx).evidenceRefs).toEqual(['step:bad-last'])
})

test('empty and all-unfinished input give null raw, not enough', () => {
  for (const input of [[], [task({ finished: false })]]) {
    expect(m.measure(input, ctx)).toEqual({ axis: 'success', raw: null, n: 0, trust: 'counted', evidenceRefs: [], enough: false, judgeId: null })
  }
})

test('work with no result to check (not verified, nothing committed) is left out, not scored 0', () => {
  expect(m.taskValue(task({ outcome: 'none', verified: false }), ctx)).toBeNull()
  expect(m.taskValue(task({ outcome: 'failing', verified: false }), ctx)).toBe(0)
  expect(m.taskValue(task({ outcome: 'committed', verified: false }), ctx)).toBe(1)
})

test('a project with no commit and no test result is not measured: null, with a reason', () => {
  const none = [task({ outcome: 'committed', resultsRecorded: false }), task({ outcome: 'failing', resultsRecorded: false })]
  for (const t of none) expect(m.taskValue(t, ctx)).toBeNull()
  const r = m.measure(none, ctx)
  expect(r.raw).toBeNull()
  expect(r.enough).toBe(false)
  expect(r.missingReason).toBe('No commits or test results were recorded for this project, so success cannot be measured.')
})

test('with results recorded the value is as before', () => {
  expect(m.taskValue(task({ outcome: 'committed', resultsRecorded: true }), ctx)).toBe(1)
  expect(m.taskValue(task({ outcome: 'failing', resultsRecorded: true }), ctx)).toBe(0)
  expect(m.measure([task({ resultsRecorded: true })], ctx).missingReason).toBeUndefined()
})

test('no commits in the project, but tests pass: 1; tests not passing: null', () => {
  expect(m.taskValue(task({ outcome: 'none', commitsRecorded: false, finalTests: 'pass' }), ctx)).toBe(1)
  expect(m.taskValue(task({ outcome: 'none', commitsRecorded: false, finalTests: 'fail' }), ctx)).toBeNull()
  expect(m.taskValue(task({ outcome: 'none', commitsRecorded: false, finalTests: 'none' }), ctx)).toBeNull()
})

test('no commits in the project, failing outcome with failing tests: 0', () => {
  expect(m.taskValue(task({ outcome: 'failing', commitsRecorded: false, finalTests: 'fail' }), ctx)).toBe(0)
})

test('commits recorded: outcome none keeps its old rule', () => {
  expect(m.taskValue(task({ outcome: 'none', verified: false, commitsRecorded: true }), ctx)).toBeNull()
  expect(m.taskValue(task({ outcome: 'none', verified: true, commitsRecorded: true, finalTests: 'pass' }), ctx)).toBe(0)
})
