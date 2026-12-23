import { expect, test } from 'bun:test'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { cp, lstat, mkdir, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { MigrateFixture } from '../trajectory/migrate-fixture'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { DoctorCommand } from './doctor-command'
import { MigrateCommand } from './migrate-command'
import { RestoreCommand } from './restore-command'

function ids(path: string): string[] {
  const s = new SqliteTrajectoryStore()
  s.open(path, { readonly: true })
  const r = s.stepIds()
  s.close()
  return r
}

test('P-04: delete the database, restore: same step count and sorted ids', async () => {
  const fx = await MigrateFixture.create()
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  const before = ids(fx.dbPath)
  await rm(fx.dbPath)
  await rm(`${fx.dbPath}-wal`, { force: true })
  await rm(`${fx.dbPath}-shm`, { force: true })
  fx.out.length = 0
  expect(await RestoreCommand.run([], fx.env())).toBe(0)
  expect(fx.out.join('\n')).toContain('counts: source 200 events in 3 sessions, database 200 steps in 3 sessions')
  const after = ids(fx.dbPath)
  expect(after.length).toBe(200)
  expect(after).toEqual(before)
})

test('restore replaces a corrupt database and exits 0', async () => {
  const fx = await MigrateFixture.create()
  await writeFile(fx.dbPath, 'plain text, not sqlite '.repeat(20))
  expect(await RestoreCommand.run([], fx.env())).toBe(0)
  expect(ids(fx.dbPath).length).toBe(200)
})

test('restore without --logs takes no new backup', async () => {
  const fx = await MigrateFixture.create()
  expect(await RestoreCommand.run([], fx.env())).toBe(0)
  expect(existsSync(fx.backups)).toBe(false)
})

test('--logs on a non-empty root without --force: exit 2, root unchanged', async () => {
  const fx = await MigrateFixture.create()
  await MigrateCommand.run([], fx.env())
  const [name] = await readdir(fx.backups)
  const sentinel = join(fx.eventsRoot, 'case-0', 'only-here.jsonl')
  await writeFile(sentinel, '')
  expect(await RestoreCommand.run(['--logs', join(fx.backups, name)], fx.env())).toBe(2)
  expect(fx.err.join('\n')).toContain('the event folder is not empty; add --force to replace it')
  expect(existsSync(sentinel)).toBe(true)
})

test('--logs --force: old root is backed up, root equals the chosen backup, database rebuilt', async () => {
  const fx = await MigrateFixture.create()
  await MigrateCommand.run([], fx.env())
  const [name] = await readdir(fx.backups)
  const chosen = join(fx.backups, name)
  const sentinel = join(fx.eventsRoot, 'case-0', 'only-here.jsonl')
  await writeFile(sentinel, 'x\n')
  fx.clock += 60_000
  expect(await RestoreCommand.run(['--logs', chosen, '--force'], fx.env())).toBe(0)
  expect(existsSync(sentinel)).toBe(false)
  const all = await readdir(fx.backups)
  expect(all.length).toBe(2)
  const fresh = all.find((n) => n !== name) as string
  expect(existsSync(join(fx.backups, fresh, 'case-0', 'only-here.jsonl'))).toBe(true)
  for (const c of ['case-0', 'case-1', 'case-2']) {
    expect((await readdir(join(fx.eventsRoot, c))).sort()).toEqual((await readdir(join(chosen, c))).sort())
  }
  expect(ids(fx.dbPath).length).toBe(200)
})

test('--logs with a missing folder: exit 2, no such backup', async () => {
  const fx = await MigrateFixture.create()
  expect(await RestoreCommand.run(['--logs', join(fx.pipelineDir, 'nope')], fx.env())).toBe(2)
  expect(fx.err.join('\n')).toContain('no such backup')
})

test('--logs refuses the event folder itself, a folder inside it, one that is no backup, and one that was cut short', async () => {
  const fx = await MigrateFixture.create()
  await MigrateCommand.run([], fx.env())
  const [name] = await readdir(fx.backups)
  const other = join(fx.pipelineDir, 'holiday')
  await mkdir(join(other, 'photos'), { recursive: true })
  await writeFile(join(other, 'photos', 'a.jpg'), 'x')
  await cp(join(fx.backups, name!), join(fx.backups, `${name}.part`), { recursive: true })
  const before = (await readdir(fx.eventsRoot, { recursive: true })).sort()
  for (const from of [fx.eventsRoot, join(fx.eventsRoot, 'case-0'), `${fx.eventsRoot}/../${basename(fx.eventsRoot)}`, other, join(fx.backups, `${name}.part`)]) {
    expect([from, await RestoreCommand.run(['--logs', from, '--force'], fx.env())]).toEqual([from, 2])
  }
  expect((await readdir(fx.eventsRoot, { recursive: true })).sort()).toEqual(before)
})

test('a restore stopped in the middle of its swap is put right by the next one; a linked event folder is copied, not the link', async () => {
  const fx = await MigrateFixture.create()
  await cp(fx.eventsRoot, `${fx.eventsRoot}.restore`, { recursive: true })
  await rename(fx.eventsRoot, `${fx.eventsRoot}.before-restore`)
  // a session goes on writing before anyone runs restore again
  await mkdir(join(fx.eventsRoot, 'case-0'), { recursive: true })
  await writeFile(join(fx.eventsRoot, 'case-0', 'live.jsonl'), `${JSON.stringify({ v: 1, id: 'live:1', ts: 1_700_000_000_000, session_id: 'live', event_type: 'tool_call', raw_tool: 'Read', case: 'case-0' })}\n`)
  await DoctorCommand.run([], fx.env())
  expect(fx.out.join('\n')).toContain('a restore was stopped half way')
  expect(await RestoreCommand.run([], fx.env())).toBe(0)
  expect(fx.out.join('\n')).toContain('the logs it had moved are back')
  expect(ids(fx.dbPath).length).toBe(201)
  const real = join(fx.pipelineDir, 'elsewhere')
  await rename(fx.eventsRoot, real)
  await symlink(real, fx.eventsRoot)
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  const [name] = await readdir(fx.backups)
  expect((await lstat(join(fx.backups, name!))).isSymbolicLink()).toBe(false)
  fx.clock += 60_000
  expect(await RestoreCommand.run(['--logs', join(fx.backups, name!), '--force'], fx.env())).toBe(0)
  expect((await lstat(fx.eventsRoot)).isSymbolicLink()).toBe(true)
  expect(ids(fx.dbPath).length).toBe(201)
})

const line = (id: string): string => `${JSON.stringify({ v: 1, id, ts: 1_700_000_000_000, session_id: 'live', event_type: 'tool_call', raw_tool: 'Read', case: 'case-0' })}\n`

test('what a session writes between the backup and the swap is in a backup, not lost', async () => {
  const fx = await MigrateFixture.create()
  await MigrateCommand.run([], fx.env())
  const [name] = await readdir(fx.backups)
  fx.clock += 60_000
  const env = fx.env()
  const out = env.out
  env.out = (text) => {
    out(text)
    if (text.startsWith('backup:')) appendFileSync(join(fx.eventsRoot, 'case-0', 'live.jsonl'), line('live:late'))
  }
  expect(await RestoreCommand.run(['--logs', join(fx.backups, name!), '--force'], env)).toBe(0)
  const held = (await readdir(fx.backups, { recursive: true })).filter((f) => f.endsWith('live.jsonl'))
  expect(held.map((f) => readFileSync(join(fx.backups, f), 'utf8'))).toEqual([line('live:late')])
  expect(existsSync(`${fx.eventsRoot}.before-restore`)).toBe(false)
})

test('a swap stopped with a linked event folder is seen by doctor and put right', async () => {
  const fx = await MigrateFixture.create()
  const real = join(fx.pipelineDir, 'elsewhere')
  await cp(fx.eventsRoot, `${real}.restore`, { recursive: true })
  await rename(fx.eventsRoot, `${real}.before-restore`)
  await symlink(real, fx.eventsRoot)
  await DoctorCommand.run([], fx.env())
  expect(fx.out.join('\n')).toContain('a restore was stopped half way')
  expect(await RestoreCommand.run([], fx.env())).toBe(0)
  expect(ids(fx.dbPath).length).toBe(200)
  expect((await lstat(fx.eventsRoot)).isSymbolicLink()).toBe(true)
})

test('logs left behind by a restore that was stopped while tidying go to the backups', async () => {
  const fx = await MigrateFixture.create()
  await cp(fx.eventsRoot, `${fx.eventsRoot}.before-restore`, { recursive: true })
  await writeFile(join(`${fx.eventsRoot}.before-restore`, 'case-0', 'live.jsonl'), line('live:only-here'))
  expect(await RestoreCommand.run([], fx.env())).toBe(0)
  const held = (await readdir(fx.backups, { recursive: true })).filter((f) => f.endsWith('live.jsonl'))
  expect(held).toHaveLength(1)
})
