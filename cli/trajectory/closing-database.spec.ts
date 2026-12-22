import { afterEach, beforeEach, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ClosingDatabase } from './closing-database'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

let dir = ''
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tm-close-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

test('close ends the connection at once: the WAL file is gone although statements are still referenced', () => {
  const path = join(dir, 'a.db')
  const db = new ClosingDatabase(path, { create: true })
  db.run('PRAGMA journal_mode = WAL')
  db.run('CREATE TABLE t (n INTEGER)')
  const held = [db.prepare('INSERT INTO t VALUES (?)'), db.query('SELECT n FROM t')]
  held[0]!.run(1)
  held[1]!.all()
  expect(existsSync(`${path}-wal`)).toBe(true)
  db.close()
  expect(existsSync(`${path}-wal`)).toBe(false)
  expect(held.length).toBe(2)
  db.close()
})

test('a closed trajectory store leaves no WAL file to change later', () => {
  const path = join(dir, 'b.db')
  const store = new SqliteTrajectoryStore()
  store.open(path)
  store.sessionIds()
  store.close()
  expect(existsSync(path)).toBe(true)
  expect(existsSync(`${path}-wal`)).toBe(false)
})
