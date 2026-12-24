import { afterEach, beforeEach, expect, test } from 'bun:test'
import { join } from 'node:path'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { MeasureDb } from '../score/measure-db.fixture'
import { BackgroundJudge } from './background-judge'
import { JudgeLock } from './judge-lock'
import { JudgeUnavailable } from './judge-unavailable'
import { ReportJudge } from './report-judge'
import { SqliteJudgeStore } from './sqlite-judge-store'
import { ScriptedJudge } from './task-judge.fixture'
import { TaskRubric } from './task-rubric'

let m: MeasureDb
beforeEach(async () => { m = await MeasureDb.create() })
afterEach(async () => { await m.close() })

/** `n` ended tasks of one step each, newest last, recorded by `harness` */
function seed(n: number, harness = 'claude-code', session = 'a'): void {
  for (let i = 0; i < n; i++) {
    m.task({ session, task: `T-${i}`, started: 1000 * (i + 1) })
    m.step({ id: `${session}${i}`, session, task: `T-${i}`, ts: 1000 * (i + 1) })
  }
  m.db.run("UPDATE task SET prompt_head = 'do it'")
  m.db.query('UPDATE session SET harness = ? WHERE id = ?').run(harness, session)
}
const done = (tokens = 100) => new ScriptedJudge((i) => ({ verdict: 'done', evidenceStepId: i.steps[0]!.id, reason: 'r', tokens }))
const run = async (judge: ScriptedJudge, raw: object = { kind: 'claude' }) => {
  const r = await new BackgroundJudge({ lock: new JudgeLock(join(m.dir, 'lock')), chooser: { choose: async () => ({ judge, reason: '', offer: null }) } }).run(m.path, 'demo', JudgeSettingsReader.from(raw))
  if (!r.ran) throw new Error(r.why)
  return r
}

test('tasks first, newest first, one call each, then steps; answers are never asked again', async () => {
  seed(3)
  const judge = done()
  const r = await run(judge)
  expect(judge.asked).toEqual(['task a/T-2', 'task a/T-1', 'task a/T-0', 'step a2', 'step a1', 'step a0'])
  expect([r.tasks?.judged, r.report.judged]).toEqual([3, 3])
  const again = done()
  const second = await run(again)
  expect(again.asked).toEqual([])
  expect([second.tasks?.cached, second.report.cached]).toEqual([3, 3])
  const store = new SqliteJudgeStore()
  store.open(m.path)
  expect(store.tasks!.get({ sessionId: 'a', taskId: 'T-1' }, 'fake', TaskRubric.VERSION)).toEqual({ session_id: 'a', task_id: 'T-1', judge_id: 'fake', rubric_version: 1, verdict: 'done', evidence_step_id: 'a1', reason: 'r', tokens: 100, step_count: expect.any(Number) })
  expect(store.tasks!.tokensUsed('fake', TaskRubric.VERSION)).toBe(300)
  store.close()
})

test('one token budget for both: what the tasks used is gone for the steps', async () => {
  seed(3)
  const judge = done(100)
  const r = await run(judge, { kind: 'claude', budgetTokens: 350 })
  expect(judge.asked.length).toBe(4)
  expect([r.tasks?.judged, r.report.judged, r.report.skipped, r.report.stopped]).toEqual([3, 1, 2, 'budget'])
  expect(r.report.notice).toContain('350 tokens')
})

test('a budget the tasks use up leaves the rest for the next run', async () => {
  seed(3)
  const judge = done(100)
  const r = await run(judge, { kind: 'claude', budgetTokens: 150 })
  expect(judge.asked).toEqual(['task a/T-2', 'task a/T-1'])
  expect([r.tasks?.judged, r.tasks?.skipped, r.report.judged]).toEqual([2, 1, 0])
  expect(r.tasks?.notice).toContain('1 task')
})

test('the privacy gate holds tasks of another harness, and of one not known', async () => {
  seed(2, 'codex', 'a')
  seed(1, '', 'b')
  const judge = done()
  const r = await run(judge)
  expect(judge.asked).toEqual([])
  expect([r.heldTasks, r.held]).toEqual([3, 3])
  const allowed = done()
  await run(allowed, { kind: 'claude', sendConsent: 'claude' })
  expect(allowed.asked.length).toBe(6)
  // a yes for another judge is no yes for this one
  m.db.run('DELETE FROM task_judgment')
  m.db.run('DELETE FROM judgment')
  for (const sendConsent of ['jev', 'agy', 'hosted']) {
    const other = done()
    await run(other, { kind: 'claude', sendConsent })
    expect(other.asked).toEqual([])
  }
})

test('a judge that cannot be reached on a task is not called again for the steps', async () => {
  seed(3)
  const judge = new ScriptedJudge(() => new JudgeUnavailable('gone'))
  const r = await run(judge)
  expect(judge.asked).toEqual(['task a/T-2'])
  expect([r.tasks?.stopped, r.report.stopped, r.report.judged, r.report.skipped]).toEqual(['unavailable', 'unavailable', 0, 3])
  expect(r.report.notice).toContain('gone')
})

test('a judge that only fails on tasks still judges the steps', async () => {
  seed(4)
  const judge = new ScriptedJudge(() => new Error('odd'))
  const r = await run(judge)
  expect(judge.asked.filter((a) => a.startsWith('task')).length).toBe(3)
  expect(r.report.judged).toBe(4)
})

test('a database from before version 11 gets its steps judged and says why the tasks are not', async () => {
  seed(2)
  m.db.run('DROP TABLE task_judgment')
  m.db.run('PRAGMA user_version = 10')
  const judge = done()
  const r = await run(judge)
  expect(r.tasks).toBeNull()
  expect(judge.asked).toEqual(['step a1', 'step a0'])
})

test('a report starts the background run for tasks without an answer, and counts their tokens', async () => {
  seed(2)
  const steps = new ScriptedJudge(() => new Error('later'))
  await run(steps)
  const report = async (raw: object) => {
    const started: string[] = []
    const out = await new ReportJudge({ env: {}, chooser: { choose: async () => ({ judge: done(), reason: '', offer: null }) }, start: (c) => started.push(c) }).run(m.path, 'demo', JudgeSettingsReader.from(raw))
    return { out, started }
  }
  const before = await report({ kind: 'claude' })
  expect(before.started).toEqual(['demo'])
  expect(before.out.notice).toContain('2 more tasks')
  // the first report that sends whole tasks says so, and how to stop
  expect(before.out.notice).toStartWith(ReportJudge.WHOLE_TASKS)
  expect(ReportJudge.WHOLE_TASKS).toContain('config judge off')
  await run(done())
  const after = await report({ kind: 'claude' })
  expect(after.started).toEqual([])
  expect(after.out.notice).toBeNull()
  expect(after.out.tokensUsed).toBe(400)
  // a task judged once: later tasks are pending, but the line is not said again
  m.db.run("DELETE FROM task_judgment WHERE task_id = 'T-1'")
  const later = await report({ kind: 'claude' })
  expect(later.out.notice).toContain('1 more task')
  expect(later.out.notice).not.toContain(ReportJudge.WHOLE_TASKS)
  m.db.run('DELETE FROM task_judgment')
  m.db.run("UPDATE session SET harness = 'codex'")
  // no task may be sent, so nothing starts and nothing is announced
  const held = await report({ kind: 'claude' })
  expect(held.started).toEqual([])
  expect(held.out.notice ?? '').not.toContain(ReportJudge.WHOLE_TASKS)
})
