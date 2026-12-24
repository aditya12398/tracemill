import { expect, test } from 'bun:test'

import type { TaskVerdictFacts } from '../judge/task-verdict-source'
import { SuccessMeasure } from './success-measure'
import { task } from './task-facts.fixture'
import { TaskSettler } from './task-settler'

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

test("no commits in the project: a task that ended on passing tests ('passed') is done; with commits recorded it keeps its rule", () => {
  expect(m.taskValue(task({ outcome: 'passed', commitsRecorded: false, finalTests: 'pass' }), ctx)).toBe(1)
  expect(m.taskValue(task({ outcome: 'passed', commitsRecorded: true, finalTests: 'pass' }), ctx)).toBe(0)
})

test('no commits in the project, failing outcome with failing tests: 0', () => {
  expect(m.taskValue(task({ outcome: 'failing', commitsRecorded: false, finalTests: 'fail' }), ctx)).toBe(0)
})

test('commits recorded: outcome none keeps its old rule', () => {
  expect(m.taskValue(task({ outcome: 'none', verified: false, commitsRecorded: true }), ctx)).toBeNull()
  expect(m.taskValue(task({ outcome: 'none', verified: true, commitsRecorded: true, finalTests: 'pass' }), ctx)).toBe(0)
})

const facts = (all: Record<string, Partial<TaskVerdictFacts>>, judgeStanding: TaskVerdictFacts['judgeStanding'] = 'passed') =>
  TaskSettler.with({ verdictFor: (id) => ({ mark: null, judge: null, evidenceStepId: null, judgeStanding, ...all[id] }) }, 'j')
const question = (taskId: string) => task({ taskId, outcome: 'none', verified: false, lastStepId: `${taskId}:last` })

test('marks, logs and a passed judge together: value, counts, disagreements and evidence', () => {
  const tasks = [
    task({ taskId: 'marked' }), task({ taskId: 'logs' }), question('judged'), question('open'), question('unsure'),
    task({ taskId: 'running', finished: false }),
  ]
  const r = new SuccessMeasure(facts({
    marked: { mark: 'not_done', judge: 'done' }, logs: { judge: 'not_done' }, judged: { judge: 'not_done', evidenceStepId: 'e1' },
    unsure: { mark: 'unsure', judge: 'unsure' }, running: { mark: 'done', judge: 'not_done' },
  })).measure(tasks, ctx)
  expect(r.settled).toEqual({ counts: { mark: 1, logs: 1, judge: 1, open: 2 }, disagreements: ['marked', 'logs'] })
  expect([r.n, r.raw]).toEqual([3, 1 / 3])
  expect([r.trust, r.judgeId]).toEqual(['counted', 'j'])
  expect(r.evidenceRefs).toContain('step:e1')
})

test('an untested or failed judge never settles a task', () => {
  for (const standing of ['untested', 'failed'] as const) {
    const r = new SuccessMeasure(facts({ a: { judge: 'done', evidenceStepId: 'e' } }, standing)).measure([question('a')], ctx)
    expect([r.raw, r.n, r.judgeId, r.settled!.counts]).toEqual([null, 0, null, { mark: 0, logs: 0, judge: 0, open: 1 }])
  }
})

test('decided by the judge alone, the area is AI-judged', () => {
  const r = new SuccessMeasure(facts({ a: { judge: 'done', evidenceStepId: 'e' } })).measure([question('a')], ctx)
  expect([r.raw, r.trust, r.judgeId]).toEqual([1, 'ai-judged', 'j'])
})

test('a project with no commits or tests recorded is measured once a mark decides a task, and says no more that it cannot be', () => {
  const t = task({ taskId: 'a', resultsRecorded: false })
  const r = new SuccessMeasure(facts({ a: { mark: 'done' } })).measure([t], ctx)
  expect([r.raw, r.missingReason]).toEqual([1, undefined])
  expect(new SuccessMeasure(facts({})).measure([t], ctx).missingReason).toContain('cannot be measured')
})

test('marks that cannot be read leave Success out and say why', () => {
  const r = new SuccessMeasure(TaskSettler.marksUnreadable('task-marks.json is not valid')).measure([task()], ctx)
  expect([r.raw, r.enough]).toEqual([null, false])
  expect(r.missingReason).toContain('task-marks.json is not valid')
})
