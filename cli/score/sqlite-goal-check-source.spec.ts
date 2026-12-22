import { afterEach, beforeEach, expect, test } from 'bun:test'

import { JudgeRubric } from '../judge/judge-rubric'
import { MeasureDb } from './measure-db.fixture'
import { SqliteGoalCheckSource } from './sqlite-goal-check-source'

let m: MeasureDb
beforeEach(async () => {
  m = await MeasureDb.create()
  m.task({ session: 'sa', task: 'T-1' })
  m.task({ session: 'sa', task: 'T-2' })
  for (const i of [1, 2, 3, 4, 5]) m.step({ id: `a${i}`, session: 'sa', task: 'T-1', ts: i })
  m.step({ id: 'b1', session: 'sa', task: 'T-2', ts: 10 })
})
afterEach(async () => { await m.close() })

const V = JudgeRubric.VERSION
function judge(step: string, verdict: string, judgeId = 'claude-1', rubric = V): void {
  m.db.query('INSERT INTO judgment (step_id, judge_id, rubric_version, verdict, reason, tokens, created) VALUES (?, ?, ?, ?, ?, 0, 0)').run(step, judgeId, rubric, verdict, '')
}
/** a judge row with a test result; the default passes (29 of 30 on the current rubric) */
function tested(right = 29, of = 30, rubric = V, id = 'claude-1'): void {
  m.db.query("INSERT INTO judge (id, kind, name, licence, runs_where, rubric_version, tested_right, tested_of) VALUES (?, 'claude', 'Claude', 'x', 'this machine', ?, ?, ?)").run(id, rubric, right, of)
}

test('counts for one task; null for a task with none; other judge and rubric ignored', () => {
  tested()
  judge('a1', 'yes'); judge('a2', 'yes'); judge('a3', 'no'); judge('a4', 'unsure')
  judge('a5', 'no', 'other'); judge('a1', 'no', 'claude-1', V - 1)
  const s = new SqliteGoalCheckSource(m.path, 'claude-1', V)
  expect(s.judgeId()).toBe('claude-1')
  expect(s.verdictsFor('sa/T-1')).toEqual({ yes: 2, no: 1, unsure: 1 })
  expect(s.verdictsFor('sa/T-2')).toBeNull()
  expect(s.verdictsFor('nope')).toBeNull()
  expect(s.verdictsFor('x/' + 'y'.repeat(10_000))).toBeNull()
  expect(s.verdictsFor("sa/T-1' OR 1=1 --")).toBeNull()
  s.close()
})

test('null when judgeId is null', () => {
  tested()
  judge('a1', 'yes')
  const s = new SqliteGoalCheckSource(m.path, null, V)
  expect(s.judgeId()).toBeNull()
  expect(s.verdictsFor('sa/T-1')).toBeNull()
  s.close()
})

test('an untested judge (no test row, or 28 of 30) gives no id and no counts, even with 100 no answers', () => {
  for (let i = 0; i < 100; i++) m.step({ id: `n${i}`, session: 'sa', task: 'T-1', ts: 100 + i })
  for (let i = 0; i < 100; i++) judge(`n${i}`, 'no')
  const s = new SqliteGoalCheckSource(m.path, 'claude-1', V)
  expect(s.judgeId()).toBeNull()
  expect(s.verdictsFor('sa/T-1')).toBeNull()
  s.close()
  m.db.query("INSERT INTO judge (id, kind, name, licence, runs_where, rubric_version, tested_right, tested_of) VALUES ('claude-1', 'claude', 'Claude', 'x', 'this machine', ?, 28, 30)").run(V)
  const f = new SqliteGoalCheckSource(m.path, 'claude-1', V)
  expect(f.judgeId()).toBeNull()
  expect(f.verdictsFor('sa/T-1')).toBeNull()
  f.close()
})

test('null when the table is missing (version below 7)', () => {
  m.db.run('DROP TABLE judgment')
  m.db.run('PRAGMA user_version = 6')
  const s = new SqliteGoalCheckSource(m.path, 'claude-1', V)
  expect(s.verdictsFor('sa/T-1')).toBeNull()
  s.close()
})
