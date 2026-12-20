import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { BackupCopier } from '../trajectory/backup-copier'
import { MigrateFixture } from '../trajectory/migrate-fixture'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { MigrateCommand } from './migrate-command'

function steps(path: string): number {
  const s = new SqliteTrajectoryStore()
  s.open(path, { readonly: true })
  const n = s.countSteps()
  s.close()
  return n
}

test('P-02: a failing backup exits 1, shows its message and makes no database', async () => {
  const fx = await MigrateFixture.create()
  const failing = { copy: async () => { throw new Error('disk full') } } as unknown as BackupCopier
  expect(await MigrateCommand.run([], fx.env(), { backup: failing })).toBe(1)
  expect(fx.err.join('\n')).toContain('disk full')
  expect(existsSync(fx.dbPath)).toBe(false)
})

test('P-03: migrate on the 3-case fixture: counts match and the backup equals the source', async () => {
  const fx = await MigrateFixture.create()
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  const out = fx.out.join('\n')
  expect(out).toContain('counts: source 200 events in 3 sessions, database 200 steps in 3 sessions')
  expect(out).toContain('malformed: 2')
  expect(out).toContain('backup: ')
  expect(out).toContain('(3 files,')
  expect(out.trim().endsWith('done')).toBe(true)
  expect(steps(fx.dbPath)).toBe(200)
  const [name] = await readdir(fx.backups)
  expect(name).toBe('events-20260102-030405')
  expect(await Bun.file(join(fx.backups, name, 'case-0', 's0.jsonl')).text()).toBe(await Bun.file(join(fx.eventsRoot, 'case-0', 's0.jsonl')).text())
})

test('migrate twice: still 200 steps and two backup folders', async () => {
  const fx = await MigrateFixture.create()
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  expect(steps(fx.dbPath)).toBe(200)
  expect((await readdir(fx.backups)).length).toBe(2)
})

test('empty events folder: nothing to migrate, empty database, exit 0', async () => {
  const fx = await MigrateFixture.create(false)
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  expect(fx.out.join('\n')).toContain('nothing to migrate')
  expect(steps(fx.dbPath)).toBe(0)
})

test('--no-backup has no effect: a backup is still taken', async () => {
  const fx = await MigrateFixture.create()
  expect(await MigrateCommand.run(['--no-backup'], fx.env())).toBe(0)
  expect((await readdir(fx.backups)).length).toBe(1)
})

test('a damaged database: migrate says run restore and exits 1', async () => {
  const fx = await MigrateFixture.create()
  await writeFile(fx.dbPath, 'this is not a database, just some text '.repeat(10))
  expect(await MigrateCommand.run([], fx.env())).toBe(1)
  expect(fx.err.join('\n')).toContain('database is damaged: run restore')
})

test('a newer-version database: its message is shown, exit 1, file untouched', async () => {
  const fx = await MigrateFixture.create()
  const { Database } = await import('bun:sqlite')
  const db = new Database(fx.dbPath, { create: true })
  db.run('PRAGMA user_version = 999')
  db.close()
  const before = await Bun.file(fx.dbPath).bytes()
  expect(await MigrateCommand.run([], fx.env())).toBe(1)
  expect(fx.err.join('\n')).toContain('newer Tracemill')
  expect(Buffer.from(await Bun.file(fx.dbPath).bytes()).equals(Buffer.from(before))).toBe(true)
})

test('a mismatch prints MISMATCH and exits 1', async () => {
  const fx = await MigrateFixture.create()
  const idle = { ingestAll: async () => ({ files: 0, skipped: 0, lines: 0, malformed: 0, steps: 0 }) }
  expect(await MigrateCommand.run([], fx.env(), { ingestor: idle })).toBe(1)
  expect(fx.out.join('\n')).toContain('MISMATCH')
})
