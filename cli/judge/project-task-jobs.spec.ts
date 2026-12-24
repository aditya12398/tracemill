import { afterEach, beforeEach, expect, test } from 'bun:test'

import { MeasureDb } from '../score/measure-db.fixture'
import { ProjectTaskJobs } from './project-task-jobs'

const NOW = 100_000_000
let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

function seed(session: string, task: string, over: { started?: number; ended?: number; finished?: number; steps?: number; request?: string; project?: string } = {}): void {
  const started = over.started ?? 1000
  m.task({ session, task, project: over.project ?? 'demo', started, ended: over.ended ?? started + 10, finished: over.finished ?? 1, steps: over.steps ?? 3 })
  m.db.query('UPDATE task SET prompt_head = ? WHERE id = ?').run(over.request ?? 'do it', `${session}/${task}`)
  m.step({ id: `${session}:${task}`, session, task, ts: started, tool: 'Edit' })
}
const jobs = () => new ProjectTaskJobs(m.path, () => NOW)
const ids = () => jobs().refs('demo').map((r) => `${r.sessionId}/${r.taskId}`)

test('this project\'s ended tasks, newest first', () => {
  seed('a', 'T-1', { started: 1000 })
  seed('b', 'T-1', { started: 3000 })
  seed('c', 'T-1', { started: 2000 })
  seed('d', 'T-1', { project: 'other' })
  expect(ids()).toEqual(['b/T-1', 'c/T-1', 'a/T-1'])
})

test('a task that may still be going on is left for later', () => {
  seed('a', 'T-1', { started: NOW - 5000 })
  seed('a', 'T-2', { started: NOW - 1000 })
  expect(ids()).toEqual(['a/T-1'])
  seed('b', 'T-1', { started: NOW - 3 * 3_600_000, ended: NOW - 2 * 3_600_000 })
  expect(ids()).toEqual(['a/T-1', 'b/T-1'])
})

test('a question of one or two steps, a task without a request, and one without steps are not asked about', () => {
  seed('a', 'T-1', { finished: 0, steps: 2 })
  seed('b', 'T-1', { finished: 0, steps: 3 })
  seed('c', 'T-1', { finished: 1, steps: 1 })
  seed('d', 'T-1', { request: '' })
  m.task({ session: 'e', task: 'T-1' })
  m.db.run("UPDATE task SET prompt_head = 'x' WHERE id = 'e/T-1'")
  expect(ids().sort()).toEqual(['b/T-1', 'c/T-1'])
})

test('the input: last 8 steps in order, the last test of the whole task, the commit, the harness kept apart', () => {
  seed('a', 'T-1', { started: 10, steps: 12 })
  m.db.run("UPDATE session SET harness = 'codex' WHERE id = 'a'")
  m.step({ id: 't1', session: 'a', task: 'T-1', ts: 11, head: 'bun', sub: 'test', outcome: 'ok' })
  m.step({ id: 't2', session: 'a', task: 'T-1', ts: 12, head: 'bun', sub: 'test', outcome: 'fail' })
  for (let i = 0; i < 9; i++) m.step({ id: `n${i}`, session: 'a', task: 'T-1', ts: 20 + i, tool: 'Edit', files: [`f${i}.ts`] })
  m.step({ id: 'prompt', session: 'a', task: 'T-1', ts: 40, event: 'user_prompt', tool: '' })
  m.step({ id: 'else', session: 'a', task: 'T-2', ts: 41 })
  m.db.run("UPDATE task SET commit_count = 1 WHERE id = 'a/T-1'")
  const [ref] = jobs().refs('demo')
  expect(ref!.harness).toBe('codex')
  const input = jobs().input(ref!)
  expect(input.steps.map((s) => s.id)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8'])
  expect(input).toMatchObject({ sessionId: 'a', taskId: 'T-1', request: 'do it', taskType: 'feature', stepCount: 12, failedSteps: 0, tests: 'failed', committed: true })
  expect(input.steps[0]!.files).toEqual(['f1.ts'])
  expect(JSON.stringify(input)).not.toContain('codex')
})

test('no test run is none, and secrets in a request are gone before anything is stored or sent', () => {
  seed('a', 'T-1', { request: 'use sk-ant-api03-abcdefghijklmnopqrst\nnow' })
  const input = jobs().input(jobs().refs('demo')[0]!)
  expect([input.tests, input.committed]).toEqual(['none', false])
  expect(input.request).not.toContain('sk-ant')
  expect(input.request).not.toContain('\n')
})
