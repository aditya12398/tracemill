import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ForwardMigrator } from '../trajectory/forward-migrator'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { SqliteJudgeStore } from './sqlite-judge-store'

let dir = ''
let path = ''
let store: SqliteJudgeStore | null = null

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tmj-'))
  path = join(dir, 'trajectories.db')
  const t = new SqliteTrajectoryStore()
  t.open(path)
  t.close()
  store = null
})
afterEach(async () => {
  store?.close()
  await rm(dir, { recursive: true, force: true })
})

const J = { id: 'j1', kind: 'claude', name: 'Claude Haiku', licence: 'x', runs_where: 'your Claude', rubric_version: 1 }
const G = { step_id: 's1', judge_id: 'j1', rubric_version: 1, verdict: 'yes' as const, reason: 'ok', tokens: 10 }

function open(): SqliteJudgeStore {
  store = new SqliteJudgeStore()
  store.open(path)
  return store
}

test('21: fresh database has judge tables and the latest version', () => {
  const t = new SqliteTrajectoryStore()
  t.open(path)
  expect(t.schemaVersion()).toBe(ForwardMigrator.LATEST)
  expect(ForwardMigrator.LATEST).toBeGreaterThanOrEqual(7)
  t.close()
  const db = new Database(path, { readonly: true })
  const names = (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name)
  db.close()
  expect(names).toContain('judge')
  expect(names).toContain('judgment')
})

test('21: open on a version-6 file throws needs migration; missing file throws', () => {
  const db = new Database(path)
  db.run('PRAGMA user_version = 6')
  db.close()
  expect(() => new SqliteJudgeStore().open(path)).toThrow('needs migration')
  expect(() => new SqliteJudgeStore().open(join(dir, 'none.db'))).toThrow('database not found')
})

test('22: judgment round trip, misses, sums', () => {
  const s = open()
  s.saveJudge(J)
  s.putJudgment(G)
  expect(s.getJudgment('s1', 'j1', 1)).toEqual(G)
  expect(s.getJudgment('s1', 'j2', 1)).toBeNull()
  expect(s.getJudgment('s1', 'j1', 2)).toBeNull()
  s.putJudgment({ ...G, step_id: 's2', tokens: 5 })
  s.putJudgment({ ...G, reason: 'again' })
  expect(s.getJudgment('s1', 'j1', 1)?.reason).toBe('again')
  expect(s.tokensUsed('j1', 1)).toBe(15)
  expect(s.tokensUsed('j1', 2)).toBe(0)
})

test('22: tests recorded and cleared by a new rubric version', () => {
  const s = open()
  s.saveJudge(J)
  expect(s.judgeRow('j1')?.tested_right).toBeNull()
  s.recordTest('j1', 1, 8, 10)
  expect(s.judgeRow('j1')).toMatchObject({ tested_right: 8, tested_of: 10 })
  s.saveJudge(J)
  expect(s.judgeRow('j1')?.tested_of).toBe(10)
  s.saveJudge({ ...J, rubric_version: 2 })
  expect(s.judgeRow('j1')).toMatchObject({ rubric_version: 2, tested_right: null, tested_of: null })
  expect(() => s.recordTest('j1', 1, 1, 1)).toThrow('rubric version mismatch')
  expect(s.judgeRow('nope')).toBeNull()
})

test('23: hostile reason stored as text', () => {
  const s = open()
  s.putJudgment({ ...G, reason: "'); DROP TABLE judgment;--" })
  expect(s.getJudgment('s1', 'j1', 1)?.reason).toBe("'); DROP TABLE judgment;--")
  expect(s.tokensUsed('j1', 1)).toBe(10)
})

test('putJudgments saves many answers in one write; one bad answer saves none', () => {
  store = new SqliteJudgeStore()
  store.open(path)
  store.saveJudge(J)
  store.putJudgments([G, { ...G, step_id: 's2', tokens: 5 }])
  expect(store.tokensUsed('j1', 1)).toBe(15)
  expect(() => store!.putJudgments([{ ...G, step_id: 's3' }, { ...G, step_id: 's4', verdict: 'maybe' as never }])).toThrow()
  expect(store.getJudgment('s3', 'j1', 1)).toBeNull()
})
