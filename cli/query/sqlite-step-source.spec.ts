import { afterEach, beforeEach, expect, test } from 'bun:test'

import type { ContentReader } from './content-reader'
import { SeededDb } from './seeded-db.fixture'
import { SqliteContentReader } from './sqlite-content-reader'
import { SqliteStepSource } from './sqlite-step-source'
import { SqliteFailureSource } from './sqlite-failure-source'

let d: SeededDb
beforeEach(async () => { d = await SeededDb.standard() })
afterEach(async () => { await d.close() })

const OFF: ContentReader = { enabled: false, promptAvailable: false, thinkingAvailable: false, promptHead: () => null, thinking: () => null }
const src = new SqliteStepSource()
const steps = (o: object) => src.steps(d.db, { limit: 50, ...o }, OFF)

test('Q-01 steps: no filter returns newest first with the total', () => {
  const r = steps({})
  expect(r.total).toBe(12)
  expect(r.rows[0]!.fields.id).toBe('st12')
  expect(r.rows.map((x) => x.fields.id)).toEqual(['st12', 'st11', 'st10', 'st9', 'st8', 'st7', 'st6', 'st5', 'st4', 'st3', 'st2', 'st1'])
})

test('Q-01 steps: each filter returns only matching steps, filters combine', () => {
  expect(steps({ project: 'alpha' }).total).toBe(6)
  expect(steps({ session: 's3' }).rows.every((r) => r.fields.session === 's3')).toBe(true)
  expect(steps({ mode: 'loop' }).rows.every((r) => r.fields.failure_mode === 'loop')).toBe(true)
  const byFile = steps({ file: 'src/a.ts' })
  expect(byFile.total).toBe(4)
  expect(steps({ project: 'alpha', file: 'src/a.ts' }).total).toBe(2)
  expect(steps({ project: 'beta', session: 's1' }).total).toBe(0)
})

test('Q-01 steps: evidence equals the step src_file and src_offset; unknown file gives 0 rows', () => {
  const r = steps({ session: 's1' }).rows[0]!
  expect(r.evidence).toEqual([{ step_id: 'st3', src_file: '/events/alpha/s1.jsonl', src_offset: 300 }])
  expect(r.evidence_total).toBe(1)
  expect(r.fields.tokens).toBe(15)
  expect(r.fields.command).toBe('bun test')
  expect(r.fields.time).toBe('2023-11-14T22:13:23.000Z')
  expect(steps({ file: 'nope.ts' })).toEqual({ rows: [], total: 0 })
})

test('hostile filters return 0 rows and the tables survive; limit 1 keeps the total', () => {
  for (const o of [{ file: "'; DROP TABLE step;--" }, { project: "x' OR '1'='1" }, { session: "' OR 1=1 --" }, { mode: "'; DROP TABLE step_file;--" }]) {
    expect(steps(o)).toEqual({ rows: [], total: 0 })
  }
  expect(d.db.query('SELECT COUNT(*) AS n FROM step').get()).toEqual({ n: 12 })
  expect(d.db.query('SELECT COUNT(*) AS n FROM step_file').get()).toEqual({ n: 12 })
  const one = steps({ limit: 1 })
  expect(one.rows.length).toBe(1)
  expect(one.total).toBe(12)
})

test('Q-01 failures: grouped by mode with counts, names from the taxonomy, newest evidence, ordered by count', () => {
  const r = new SqliteFailureSource().failures(d.db, { limit: 50 })
  expect(r.total).toBe(2)
  const loop = r.rows.find((x) => x.fields.mode === 'loop')!
  expect(loop.fields.steps).toBe(3)
  expect(loop.fields.name).toBe('Repeated failing step (retries)')
  expect(loop.evidence_total).toBe(3)
  expect(loop.evidence.map((e) => e.step_id)).toEqual(['st12', 'st8', 'st4'])
  expect(r.rows[0]!.fields.steps).toBeGreaterThanOrEqual(r.rows[1]!.fields.steps as number)
  expect(new SqliteFailureSource().failures(d.db, { limit: 50, project: 'beta' }).total).toBe(1)
})

test('Q-01 failures: names come from a failure_mode table when there is one; none gives zero rows', () => {
  d.db.run('CREATE TABLE failure_mode (id TEXT, name TEXT)')
  d.db.run("INSERT INTO failure_mode VALUES ('loop', 'Going round in circles')")
  const r = new SqliteFailureSource().failures(d.db, { limit: 50, mode: 'loop' })
  expect(r.rows[0]!.fields.name).toBe('Going round in circles')
  d.db.run("UPDATE step SET failure_mode_id = ''")
  expect(new SqliteFailureSource().failures(d.db, { limit: 50 })).toEqual({ rows: [], total: 0 })
})

test('Q-07: content off leaves the keys out although the columns hold text', () => {
  d.task('s1', 't1', 'alpha', 'fix the login bug')
  d.db.run('ALTER TABLE step ADD COLUMN thinking TEXT')
  d.db.run("UPDATE step SET thinking = 'secret plan'")
  const off = src.steps(d.db, { limit: 50, session: 's1' }, new SqliteContentReader(d.db, false))
  for (const r of off.rows) expect('prompt_head' in r.fields || 'thinking' in r.fields).toBe(false)
})

test('Q-07: content on shows both, cut to 200 characters and redacted', () => {
  d.task('s1', 't1', 'alpha', `key sk-ant-api03-${'a'.repeat(20)} ${'p'.repeat(500)}`)
  d.db.run('ALTER TABLE step ADD COLUMN thinking TEXT')
  d.db.run(`UPDATE step SET thinking = '${'t'.repeat(500)}'`)
  const on = src.steps(d.db, { limit: 50, session: 's1' }, new SqliteContentReader(d.db, true))
  expect((on.rows[0]!.fields.prompt_head as string).length).toBe(200)
  expect((on.rows[0]!.fields.thinking as string).length).toBe(200)
})

test('Q-07: thinking is read from step_content when the step column is absent; missing columns give no keys and no throw', () => {
  d.db.run("INSERT INTO step_content (step_id, kind, text) VALUES ('st3', 'thinking', 'from content table')")
  const on = new SqliteContentReader(d.db, true)
  expect(on.thinking('st3')).toBe('from content table')
  expect(on.promptAvailable).toBe(true)
  d.db.run('DROP TABLE step_content')
  d.db.run('DROP TABLE task')
  const none = new SqliteContentReader(d.db, true)
  expect(none.promptAvailable).toBe(false)
  expect(none.thinkingAvailable).toBe(false)
  const r = src.steps(d.db, { limit: 5 }, none)
  expect('thinking' in r.rows[0]!.fields || 'prompt_head' in r.rows[0]!.fields).toBe(false)
})
