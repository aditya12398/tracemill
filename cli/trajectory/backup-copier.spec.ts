import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BackupCopier } from './backup-copier'
import { MigrateFixture } from './migrate-fixture'

const NOW = new Date(2026, 0, 2, 3, 4, 5).getTime()

test('copies a 3-case tree: counts and bytes equal, modes 0600 and 0700', async () => {
  const fx = await MigrateFixture.create()
  const r = await new BackupCopier(() => NOW).copy(fx.eventsRoot, fx.backups)
  expect(r.path).toBe(join(fx.backups, 'events-20260102-030405'))
  expect(r.files).toBe(3)
  expect(r.bytes).toBeGreaterThan(0)
  expect((await stat(r.path)).mode & 0o777).toBe(0o700)
  expect((await stat(join(r.path, 'case-0'))).mode & 0o777).toBe(0o700)
  expect((await stat(join(r.path, 'case-0', 's0.jsonl'))).mode & 0o777).toBe(0o600)
  expect((await stat(join(r.path, 'case-0', 's0.jsonl'))).size).toBe((await stat(join(fx.eventsRoot, 'case-0', 's0.jsonl'))).size)
})

test('missing or empty root returns zeros and creates nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tm-bk-'))
  const copier = new BackupCopier(() => NOW)
  expect(await copier.copy(join(dir, 'nope'), join(dir, 'b'))).toEqual({ path: '', files: 0, bytes: 0 })
  await mkdir(join(dir, 'empty'))
  expect(await copier.copy(join(dir, 'empty'), join(dir, 'b'))).toEqual({ path: '', files: 0, bytes: 0 })
  expect(existsSync(join(dir, 'b'))).toBe(false)
})

test('a copy that drops a file throws and removes the partial folder', async () => {
  const fx = await MigrateFixture.create()
  const dropping = async (from: string, to: string): Promise<void> => {
    const { cp, rm } = await import('node:fs/promises')
    await cp(from, to, { recursive: true })
    await rm(join(to, 'case-1', 's1.jsonl'))
  }
  const copier = new BackupCopier(() => NOW, dropping)
  await expect(copier.copy(fx.eventsRoot, fx.backups)).rejects.toThrow('backup did not match the source')
  expect(await readdir(fx.backups)).toEqual([])
})

test('two backups in the same second get a -2 suffix and never overwrite', async () => {
  const fx = await MigrateFixture.create()
  const copier = new BackupCopier(() => NOW)
  const a = await copier.copy(fx.eventsRoot, fx.backups)
  const b = await copier.copy(fx.eventsRoot, fx.backups)
  expect(b.path).toBe(`${a.path}-2`)
  expect(existsSync(a.path)).toBe(true)
})

test('a case folder holding a stray file still counts', async () => {
  const fx = await MigrateFixture.create()
  await writeFile(join(fx.eventsRoot, 'case-2', 'extra.txt'), 'x')
  const r = await new BackupCopier(() => NOW).copy(fx.eventsRoot, fx.backups)
  expect(r.files).toBe(4)
})
