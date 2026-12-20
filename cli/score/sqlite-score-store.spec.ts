import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { statSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ForwardMigrator } from '../trajectory/forward-migrator'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { AXIS_IDS } from './axis-id'
import type { ScoreResult } from './score-result'
import { SqliteScoreStore } from './sqlite-score-store'

let dir = ''
let path = ''
let store: SqliteScoreStore

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-score-'))
  path = join(dir, 'db.sqlite')
  store = new SqliteScoreStore()
})
afterEach(async () => {
  store.close()
  await rm(dir, { recursive: true, force: true })
})

function result(over: Partial<ScoreResult> = {}): ScoreResult {
  return {
    scope: { kind: 'project', id: 'demo' }, mode: 'build', composite: 72.5, grade: 'B',
    axes: AXIS_IDS.map((axis) => ({
      axis, raw: 0.5, score: 70, weight: 100 / 6, trust: 'counted' as const, n: 25,
      floorApplied: false, dropped: null, evidenceRefs: ['step:a'], judgeId: null,
    })),
    weakest: 'success', earlyEstimate: false, smallSample: true,
    counts: { finishedTotal: 30, neededTotal: 20, inScope: 3, neededScope: 5 },
    notes: ['a note'], curveVersion: 'default-1', judgeId: '', confidence: 'low', computedAt: 1000, ...over,
  }
}

test('file mode 0600 and schema at least 5 with both tables', () => {
  store.open(path)
  expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(ForwardMigrator.latest()).toBeGreaterThanOrEqual(5)
  const db = new Database(path, { readonly: true })
  expect((db.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBeGreaterThanOrEqual(5)
  const names = (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name)
  expect(names).toContain('score')
  expect(names).toContain('reference_curve')
  db.close()
})

test('save then find round-trips every field', () => {
  store.open(path)
  const r = result({ judgeId: 'judge-1', composite: null, grade: null, weakest: null })
  store.save(r)
  expect(store.find(r.scope, r.mode)).toEqual(r)
})

test('same key twice keeps one row', () => {
  store.open(path)
  store.save(result())
  store.save(result({ composite: 80, computedAt: 2000 }))
  const db = new Database(path, { readonly: true })
  expect((db.query('SELECT COUNT(*) AS n FROM score').get() as { n: number }).n).toBe(1)
  db.close()
  expect(store.find({ kind: 'project', id: 'demo' }, 'build')!.composite).toBe(80)
})

test('new curve version keeps both; find returns the newer', () => {
  store.open(path)
  store.save(result({ computedAt: 1000 }))
  store.save(result({ curveVersion: 'own-1:all:20:abcdef12', composite: 60, computedAt: 3000 }))
  const db = new Database(path, { readonly: true })
  expect((db.query('SELECT COUNT(*) AS n FROM score').get() as { n: number }).n).toBe(2)
  db.close()
  const f = store.find({ kind: 'project', id: 'demo' }, 'build')!
  expect(f.computedAt).toBe(3000)
  expect(f.curveVersion).toBe('own-1:all:20:abcdef12')
})

test('unknown scope and other mode return null', () => {
  store.open(path)
  store.save(result())
  expect(store.find({ kind: 'project', id: 'nope' }, 'build')).toBeNull()
  expect(store.find({ kind: 'project', id: 'demo' }, 'fix')).toBeNull()
  expect(store.find({ kind: 'session', id: 'demo' }, 'build')).toBeNull()
})

test('curve rows round-trip; saving the same version twice is a no-op', () => {
  store.open(path)
  const rows = [{ axis: 'success' as const, mode: 'all' as const, p10: 1, p50: 2, p90: 3, n: 21 }]
  store.saveCurve('own-1:all:21:aaaaaaaa', rows)
  store.saveCurve('own-1:all:21:aaaaaaaa', [{ ...rows[0], p50: 99 }])
  expect(store.curveRows('own-1:all:21:aaaaaaaa')).toEqual(rows)
  expect(store.curveRows('missing')).toEqual([])
})

test('hostile and huge scope ids', () => {
  store.open(path)
  const hostile = { kind: 'project' as const, id: "'; DROP TABLE score;--" }
  store.save(result({ scope: hostile }))
  expect(store.find(hostile, 'build')!.scope.id).toBe(hostile.id)
  const huge = { kind: 'project' as const, id: 'x'.repeat(10_000) }
  store.save(result({ scope: huge }))
  expect(store.find(huge, 'build')!.scope.id).toHaveLength(10_000)
  expect(store.find(hostile, 'build')).not.toBeNull()
})

test('a store that is not open throws', () => {
  expect(() => store.save(result())).toThrow('score store is not open')
  expect(() => store.find({ kind: 'project', id: 'a' }, 'build')).toThrow('score store is not open')
  expect(() => store.saveCurve('v', [])).toThrow('score store is not open')
  expect(() => store.curveRows('v')).toThrow('score store is not open')
})

test('a newer database still throws through open, prefixed', () => {
  const db = new Database(path)
  db.run('PRAGMA user_version = 99')
  db.close()
  expect(() => store.open(path)).toThrow(/database is from a newer Tracemill/)
})

test('reopening keeps trajectory steps', () => {
  const t = new SqliteTrajectoryStore()
  t.open(path)
  const db0 = new Database(path)
  db0.run("INSERT INTO session (id, case_name, project, started, ended, branch, title) VALUES ('s','c','p',1,2,'b','t')")
  db0.close()
  t.close()
  store.open(path)
  store.save(result())
  store.close()
  store.open(path)
  const db = new Database(path, { readonly: true })
  expect((db.query('SELECT COUNT(*) AS n FROM session').get() as { n: number }).n).toBe(1)
  db.close()
  expect(store.find({ kind: 'project', id: 'demo' }, 'build')).not.toBeNull()
})
