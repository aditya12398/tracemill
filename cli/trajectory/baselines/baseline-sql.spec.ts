import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ForwardMigrator } from '../forward-migrator'
import { SqliteTrajectoryStore } from '../sqlite-trajectory-store'
import { SCHEMA_BASELINES } from './schema-baselines'
import type { BaselineSet, TaskBaseline } from './baseline-types'
import { step } from './step-fixture'

let dir = ''
let store: SqliteTrajectoryStore
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-bsql-'))
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
})
afterEach(async () => { store.close(); await rm(dir, { recursive: true, force: true }) })

const task = (id: string, over: Partial<TaskBaseline> = {}): TaskBaseline => ({
  task_id: id, session_id: 's1', case_name: 'c1', type_tag: 'bugfix', mode: 'Fix bugs', outcome: 'committed', finished: true,
  corrections: 1, loops: 2, rework: 3, mistakes: 6, correction_conf: 'low', loop_conf: 'locked', rework_conf: 'low', first5_count: 0,
  wall_ms: 10, active_ms: 5, tokens_in: 1, tokens_out: 2, cache_read: 3, cache_write: 4, failure_modes: '', ...over,
})
const set = (over: Partial<BaselineSet> = {}): BaselineSet => ({
  tasks: [task('s1/T-1')], evidence: [], firstSteps: [], types: [], files: [], fileEvidence: [], computedAt: 99, ...over,
})
const count = (table: string): number =>
  (new Database(join(dir, 't.db'), { readonly: true }).query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

test('migration: a database at the previous latest opens at the new latest with 7 empty baseline tables, cursors kept', () => {
  const path = join(dir, 't.db')
  const before = ForwardMigrator.latest()
  expect(before).toBeGreaterThanOrEqual(8)
  store.close()
  // make the database look one version behind: drop what the last step made
  const old = new Database(path)
  for (const t of ['baseline_task', 'baseline_evidence', 'baseline_first_step', 'baseline_type', 'baseline_file', 'baseline_file_evidence', 'baseline_meta']) old.run(`DROP TABLE ${t}`)
  old.run(`PRAGMA user_version = ${before - 2}`) // one version behind the baseline step (v8), which is no longer the latest
  old.run("INSERT INTO ingest_cursor VALUES ('f', 1, 1, 'h')")
  old.close()
  store.open(path)
  expect(store.schemaVersion()).toBe(before)
  const db = new Database(path, { readonly: true })
  const names = (db.query("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'baseline_%'").all() as { name: string }[]).map((r) => r.name).sort()
  expect(names).toEqual(['baseline_evidence', 'baseline_file', 'baseline_file_evidence', 'baseline_first_step', 'baseline_meta', 'baseline_task', 'baseline_type'])
  expect((db.query('SELECT COUNT(*) AS n FROM ingest_cursor').get() as { n: number }).n).toBe(1)
  for (const t of names) expect((db.query(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0)
  expect(SCHEMA_BASELINES.length).toBeGreaterThan(7)
  db.close()
})

test('replaceBaselines replaces everything; reads map rows back; meta written', () => {
  store.replaceBaselines(set({ evidence: [{ task_id: 's1/T-1', measure: 'loop', pos: 1, step_id: 'a', src_file: 'f', src_offset: 3 }] }))
  store.replaceBaselines(set({ tasks: [task('s1/T-2'), task('s1/T-3', { type_tag: 'docs', finished: false })] }))
  expect(store.baselineTasks().map((t) => t.task_id)).toEqual(['s1/T-2', 's1/T-3'])
  expect(store.baselineTasks({ typeTag: 'docs' })[0]).toMatchObject({ finished: false, correction_conf: 'low', loop_conf: 'locked' })
  expect(store.baselineTasks({ mode: 'nope' })).toEqual([])
  expect(store.baselineEvidence('s1/T-1')).toEqual([])
  expect(count('baseline_meta')).toBe(2)
})

test('hostile paths are stored as text through bound parameters', () => {
  const paths = ["'); DROP TABLE baseline_file;--", 'a\nb', 'x'.repeat(4096)]
  store.replaceBaselines(set({
    files: paths.map((path) => ({ case_name: '../x', path, touches: 1, agent_ms: 5, subagent_ms: 0, union_ms: 5 })),
    fileEvidence: paths.map((path) => ({ case_name: '../x', path, pos: 1, step_id: 's', src_file: 'f', src_offset: 0, duration_ms: 5 })),
  }))
  expect(store.baselineFiles().map((f) => f.path).sort()).toEqual([...paths].sort())
  expect(store.baselineFileEvidence('../x', paths[0]!).length).toBe(1)
  expect(store.baselineFiles({ limit: 1 }).length).toBe(1)
})

test('failureModeCounts, stepRefs and indexedSessions', () => {
  store.upsertSteps([
    step({ id: 'a', failure_mode_id: 'loop', src_offset: 7 }), step({ id: 'b', failure_mode_id: 'loop' }),
    step({ id: 'c', failure_mode_id: 'syntax' }), step({ id: 'd' }),
  ])
  expect(store.failureModeCounts().sort((x, y) => x.failure_mode_id.localeCompare(y.failure_mode_id))).toEqual([
    { session_id: 's1', task_id: 'T-1', failure_mode_id: 'loop', n: 2 },
    { session_id: 's1', task_id: 'T-1', failure_mode_id: 'syntax', n: 1 },
  ])
  expect(store.stepRefs(['a', 'zzz']).get('a')).toEqual({ src_file: '/log/c1.jsonl', src_offset: 7 })
  expect(store.stepRefs(['zzz']).size).toBe(0)
  expect(store.indexedSessions()).toEqual([])
})
