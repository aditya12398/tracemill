import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { MigrateFixture } from '../trajectory/migrate-fixture'
import { MigrateCommand } from './migrate-command'
import { SamplesCommand } from './samples-command'

async function migrated(): Promise<MigrateFixture> {
  const fx = await MigrateFixture.create()
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  fx.out.length = 0
  return fx
}

test('a good database: 10 samples, 0 with differences, exit 0', async () => {
  const fx = await migrated()
  expect(await SamplesCommand.run([], fx.env())).toBe(0)
  const out = fx.out.join('\n')
  expect(out).toContain('10 samples, 0 with differences')
  expect(out.match(/^sample \d+ of 10: /gm)?.length).toBe(10)
  expect(out.match(/^match$/gm)?.length).toBe(10)
  expect(out).toContain('stored: tool=Bash cmd=bun test outcome=ok tokens=1/1 duration_ms=5 files=0')
})

test('--count 3 --seed 7 prints 3 blocks', async () => {
  const fx = await migrated()
  expect(await SamplesCommand.run(['--count', '3', '--seed', '7'], fx.env())).toBe(0)
  expect(fx.out.join('\n').match(/^sample \d+ of 3: /gm)?.length).toBe(3)
  expect(fx.out[fx.out.length - 1]).toBe('3 samples, 0 with differences')
})

test('a tampered stored tool: exit 1 and MISMATCH tool', async () => {
  const fx = await migrated()
  const db = new Database(fx.dbPath)
  db.run("UPDATE step SET tool = 'Edit'")
  db.close()
  expect(await SamplesCommand.run(['--count', '2'], fx.env())).toBe(1)
  const out = fx.out.join('\n')
  expect(out).toContain('MISMATCH tool: stored Edit, source Bash')
  expect(out).toContain('2 samples, 2 with differences')
})

test('a missing source file: SOURCE MISSING and exit 1', async () => {
  const fx = await migrated()
  const { rm } = await import('node:fs/promises')
  await rm(fx.eventsRoot, { recursive: true })
  expect(await SamplesCommand.run(['--count', '1'], fx.env())).toBe(1)
  expect(fx.out.join('\n')).toContain('SOURCE MISSING')
})

test('no database or an older one: no database message and exit 2', async () => {
  const fx = await MigrateFixture.create()
  expect(await SamplesCommand.run([], fx.env())).toBe(2)
  expect(fx.err.join('\n')).toContain('no database')
  const old = new Database(fx.dbPath, { create: true })
  old.run('PRAGMA user_version = 1')
  old.close()
  expect(await SamplesCommand.run([], fx.env())).toBe(2)
})

test('count is clamped to 1..100', async () => {
  const fx = await migrated()
  expect(await SamplesCommand.run(['--count', '0'], fx.env())).toBe(0)
  expect(fx.out[fx.out.length - 1]).toBe('1 samples, 0 with differences')
})
