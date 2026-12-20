import { afterEach, beforeEach, expect, test } from 'bun:test'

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

function judge(step: string, verdict: string, judgeId = 'claude-1', rubric = 1): void {
  m.db.query('INSERT INTO judgment (step_id, judge_id, rubric_version, verdict, reason, tokens, created) VALUES (?, ?, ?, ?, ?, 0, 0)').run(step, judgeId, rubric, verdict, '')
}

test('counts for one task; null for a task with none; other judge and rubric ignored', () => {
  judge('a1', 'yes'); judge('a2', 'yes'); judge('a3', 'no'); judge('a4', 'unsure')
  judge('a5', 'no', 'other'); judge('a1', 'no', 'claude-1', 2)
  const s = new SqliteGoalCheckSource(m.path, 'claude-1', 1)
  expect(s.judgeId()).toBe('claude-1')
  expect(s.verdictsFor('sa/T-1')).toEqual({ yes: 2, no: 1, unsure: 1 })
  expect(s.verdictsFor('sa/T-2')).toBeNull()
  expect(s.verdictsFor('nope')).toBeNull()
  expect(s.verdictsFor('x/' + 'y'.repeat(10_000))).toBeNull()
  expect(s.verdictsFor("sa/T-1' OR 1=1 --")).toBeNull()
  s.close()
})

test('null when judgeId is null', () => {
  judge('a1', 'yes')
  const s = new SqliteGoalCheckSource(m.path, null, 1)
  expect(s.judgeId()).toBeNull()
  expect(s.verdictsFor('sa/T-1')).toBeNull()
  s.close()
})

test('null when the table is missing (version below 7)', () => {
  m.db.run('DROP TABLE judgment')
  m.db.run('PRAGMA user_version = 6')
  const s = new SqliteGoalCheckSource(m.path, 'claude-1', 1)
  expect(s.verdictsFor('sa/T-1')).toBeNull()
  s.close()
})
