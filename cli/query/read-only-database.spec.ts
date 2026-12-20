import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm, stat, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { QueryErrors } from './query-errors'
import { ReadOnlyDatabase } from './read-only-database'
import { SeededDb } from './seeded-db.fixture'

let seeded: SeededDb
let dir = ''
beforeEach(async () => { seeded = await SeededDb.standard(); dir = await mkdtemp(join(tmpdir(), 'tm-q-e-')) })
afterEach(async () => { await seeded.close(); await rm(dir, { recursive: true, force: true }) })

function message(work: () => unknown, path: string): string {
  try { work(); return '' } catch (e) { return QueryErrors.plain(e, path) }
}

test('Q-03: a missing file is reported and nothing is created', () => {
  const path = join(dir, 'none.db')
  expect(message(() => ReadOnlyDatabase.open(path), path)).toContain(`no database at ${path}`)
  expect(Bun.file(path).size).toBe(0)
})

test('Q-03: a text file is reported as damaged', async () => {
  const path = join(dir, 'bad.db')
  await writeFile(path, 'this is not a database, just some text that is long enough to read')
  expect(message(() => ReadOnlyDatabase.open(path), path)).toContain(`the database is damaged: delete ${path}`)
})

test('Q-03: a database below the latest schema needs migration', () => {
  const path = join(dir, 'old.db')
  const d = new Database(path)
  d.run('CREATE TABLE step (id TEXT)')
  d.run('PRAGMA user_version = 1')
  d.close()
  expect(message(() => ReadOnlyDatabase.open(path), path)).toContain('database needs migration')
})

test('Q-03: a database locked by another connection gives the busy message', () => {
  const path = join(dir, 'lock.db')
  const a = new Database(path)
  a.run('CREATE TABLE t (x)')
  a.run('PRAGMA user_version = 99')
  a.run('BEGIN EXCLUSIVE')
  try {
    expect(message(() => ReadOnlyDatabase.open(path), path)).toBe('the database is busy; try again in a moment')
  } finally { a.run('ROLLBACK'); a.close() }
})

test('Q-02: a write through the handle throws readonly; file bytes and mtime unchanged', async () => {
  seeded.db.close()
  const before = await readFile(seeded.path)
  const m = (await stat(seeded.path)).mtimeMs
  const db = ReadOnlyDatabase.open(seeded.path)
  expect(db.query('SELECT COUNT(*) AS n FROM step').get()).toEqual({ n: 12 })
  expect(() => db.run("INSERT INTO step_file (step_id, path) VALUES ('x', 'y')")).toThrow(/readonly/)
  db.close()
  expect((await stat(seeded.path)).mtimeMs).toBe(m)
  expect(Buffer.compare(before, await readFile(seeded.path))).toBe(0)
  seeded.db = new Database(seeded.path) as never
})
