import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { ev, logs } from './event-fixture'
import { QueryBootstrap } from './query-bootstrap'

const ROOT = '/events'
let dir = ''
let files: MemoryFileStore
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tm-qb-')); files = new MemoryFileStore() })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

const count = (p: string): number => { const d = new Database(p, { readonly: true }); const n = (d.query('SELECT COUNT(*) AS n FROM step').get() as { n: number }).n; d.close(); return n }

test('Q-04: builds the database (0600) with progress (1,3) (2,3) (3,3); a second call does not rebuild; refresh adds new lines', async () => {
  await logs(files, 3)
  const db = join(dir, 'pipeline', 'trajectories.db')
  const progress: string[] = []
  const boot = new QueryBootstrap(files, ROOT, db)
  expect(await boot.ensure({ refresh: false }, (a, b) => progress.push(`${a},${b}`))).toEqual({ built: true })
  expect(progress).toEqual(['1,3', '2,3', '3,3'])
  expect((await stat(db)).mode & 0o777).toBe(0o600)
  expect(count(db)).toBe(6)
  await files.append(`${ROOT}/demo/s1.jsonl`, EventLine.serialize(ev('s1', 3)) + '\n')
  const again: string[] = []
  expect(await boot.ensure({ refresh: false }, (a, b) => again.push(`${a},${b}`))).toEqual({ built: false })
  expect(again).toEqual([])
  expect(count(db)).toBe(6)
  expect(await boot.ensure({ refresh: true }, () => {})).toEqual({ built: true })
  expect(count(db)).toBe(7)
})

test('an empty events root builds an empty valid database; a log of only malformed lines too', async () => {
  const db = join(dir, 'a.db')
  expect(await new QueryBootstrap(files, ROOT, db).ensure({ refresh: false }, () => {})).toEqual({ built: true })
  expect(count(db)).toBe(0)
  await files.write(`${ROOT}/demo/bad.jsonl`, 'not json\n{also not\n')
  const db2 = join(dir, 'b.db')
  await new QueryBootstrap(files, ROOT, db2).ensure({ refresh: false }, () => {})
  expect(count(db2)).toBe(0)
})
