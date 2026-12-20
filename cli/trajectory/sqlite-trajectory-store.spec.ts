import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { statSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ForwardMigrator } from './forward-migrator'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'
import type { StepRow } from './step-row'

let dir = ''
let store: SqliteTrajectoryStore | null = null

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-'))
  store = null
})

afterEach(async () => {
  store?.close()
  await rm(dir, { recursive: true, force: true })
})

function row(id: string, over: Partial<StepRow> = {}): StepRow {
  return {
    id, case_name: 'c1', session_id: 's1', task_id: 't1', ts: 1000, stage: 'build',
    event_type: 'tool_call', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test',
    outcome: 'ok', tokens_in: 1, tokens_out: 1, cache_read: 0, cache_write: 0,
    duration_ms: 5, actor_kind: 'main', agent_type: '', model: '', friction_kind: '',
    failure_mode_id: '', commit_sha: '', src_file: '/log/a.jsonl', src_offset: 0,
    files: [], ...over,
  }
}

function opened(path = join(dir, 'trajectories.db')): SqliteTrajectoryStore {
  store = new SqliteTrajectoryStore()
  store.open(path)
  return store
}

test('open on a new temp path creates the file with mode 0600, WAL file 0600, schema v1', () => {
  const path = join(dir, 'trajectories.db')
  const s = opened(path)
  expect(statSync(path).mode & 0o777).toBe(0o600)
  s.upsertSteps([row('a')])
  if (existsSync(`${path}-wal`)) expect(statSync(`${path}-wal`).mode & 0o777).toBe(0o600)
  expect(s.schemaVersion()).toBe(ForwardMigrator.latest())
})

test('upsert 3 rows in 2 sessions: counts and sorted ids', () => {
  const s = opened()
  s.upsertSteps([row('b', { session_id: 's1' }), row('a', { session_id: 's2' }), row('c', { session_id: 's1' })])
  expect(s.countSteps()).toBe(3)
  expect(s.countSessions()).toBe(2)
  expect(s.stepIds()).toEqual(['a', 'b', 'c'])
})

test('upserting the same 3 rows again leaves counts at 3', () => {
  const s = opened()
  const rows = [row('a'), row('b', { session_id: 's2' }), row('c')]
  s.upsertSteps(rows)
  s.upsertSteps(rows)
  expect(s.countSteps()).toBe(3)
  expect(s.countSessions()).toBe(2)
})

test('fill rule: empty or zero values are filled by a later value, then kept', () => {
  const s = opened()
  s.upsertSteps([row('A', { tokens_out: 0, model: '' })])
  s.upsertSteps([row('A', { tokens_out: 50, model: 'haiku' })])
  let got = s.stepsBySession('s1')[0]
  expect(got.tokens_out).toBe(50)
  expect(got.model).toBe('haiku')
  s.upsertSteps([row('A', { tokens_out: 99 })])
  got = s.stepsBySession('s1')[0]
  expect(got.tokens_out).toBe(50)
})

test('stepsByFile returns steps touching the path newest first, unknown path gives []', () => {
  const s = opened()
  s.upsertSteps([
    row('old', { ts: 1, files: ['/a/b.ts'] }),
    row('new', { ts: 3, files: ['/a/b.ts', '/x.ts'] }),
    row('other', { ts: 2, files: ['/y.ts'] }),
  ])
  expect(s.stepsByFile('/a/b.ts', 10).map((r) => r.id)).toEqual(['new', 'old'])
  expect(s.stepsByFile('/nope.ts', 10)).toEqual([])
})

test('stepsByMode returns steps with the failure mode newest first', () => {
  const s = opened()
  s.upsertSteps([
    row('m1', { ts: 1, failure_mode_id: 'loop' }),
    row('m2', { ts: 2, failure_mode_id: 'loop' }),
    row('n1', { ts: 3, failure_mode_id: 'other' }),
  ])
  expect(s.stepsByMode('loop', 10).map((r) => r.id)).toEqual(['m2', 'm1'])
})

test('stepsBySession returns ts ascending', () => {
  const s = opened()
  s.upsertSteps([row('late', { ts: 30 }), row('early', { ts: 10 }), row('mid', { ts: 20 })])
  expect(s.stepsBySession('s1').map((r) => r.ts)).toEqual([10, 20, 30])
})

test('cursor round-trips, deleteCursors clears, unknown file gives null', () => {
  const s = opened()
  const c = { file: '/log/a.jsonl', size: 100, offset: 40, prefix_hash: 'abc' }
  expect(s.cursor('/log/none.jsonl')).toBeNull()
  s.setCursor(c)
  expect(s.cursor(c.file)).toEqual(c)
  s.deleteCursors()
  expect(s.cursor(c.file)).toBeNull()
})

test('transaction rollback: a throw inside leaves no rows', () => {
  const s = opened()
  expect(() => s.transaction(() => {
    s.upsertSteps([row('x')])
    throw new Error('boom')
  })).toThrow('boom')
  expect(s.countSteps()).toBe(0)
})

test('a database at user_version 99 makes open throw and leaves its bytes unchanged', () => {
  const path = join(dir, 'future.db')
  const db = new Database(path, { create: true })
  db.run('CREATE TABLE future (x INTEGER)')
  db.run('PRAGMA user_version = 99')
  db.close()
  const before = readFileSync(path)
  store = new SqliteTrajectoryStore()
  expect(() => store!.open(path)).toThrow('newer Tracemill')
  expect(readFileSync(path).equals(before)).toBe(true)
})

test('readonly open of a current-version database works, a write attempt throws', () => {
  const path = join(dir, 'trajectories.db')
  opened(path).close()
  const ro = new SqliteTrajectoryStore()
  store = ro
  ro.open(path, { readonly: true })
  expect(ro.schemaVersion()).toBe(ForwardMigrator.latest())
  expect(() => ro.upsertSteps([row('x')])).toThrow()
})

test('hostile string in cmd_sub round-trips and the step table still exists', () => {
  const path = join(dir, 'trajectories.db')
  const s = opened(path)
  const hostile = "'; DROP TABLE step; --"
  s.upsertSteps([row('h', { cmd_sub: hostile })])
  expect(s.stepsBySession('s1')[0].cmd_sub).toBe(hostile)
  const check = new Database(path, { readonly: true })
  const names = check.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'step'").all()
  check.close()
  expect(names.length).toBe(1)
})

test('a text file that is not SQLite makes open throw with the trajectory store prefix', () => {
  const path = join(dir, 'text.db')
  writeFileSync(path, 'this is not a database, just text and more text to pass the header size')
  store = new SqliteTrajectoryStore()
  let message = ''
  try { store.open(path) } catch (e) { message = (e as Error).message }
  expect(message.startsWith('trajectory store:')).toBe(true)
})

test('sessionIds returns the distinct non-empty session ids, sorted; an empty store gives []', () => {
  const s = opened()
  expect(s.sessionIds()).toEqual([])
  s.upsertSteps([row('a', { session_id: 's2' }), row('b', { session_id: 's1' }), row('c', { session_id: 's2' }), row('d', { session_id: '' })])
  expect(s.sessionIds()).toEqual(['s1', 's2'])
})
