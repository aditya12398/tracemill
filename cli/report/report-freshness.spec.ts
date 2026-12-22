import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { ReportCommand } from '../commands/report-command'
import { ViewCommand } from '../commands/view-command'
import { QueryBootstrap } from '../query/query-bootstrap'
import { ForwardMigrator } from '../trajectory/forward-migrator'
import { MigrateFixture } from '../trajectory/migrate-fixture'
import type { ReportData } from './report-data'

type Shown = Pick<ReportData, 'dbStats' | 'health'>
const shown = (path: string): Shown => JSON.parse(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(readFileSync(path, 'utf8'))![1]!) as Shown
const version = (db: string): number => { const d = new Database(db, { readonly: true }); const v = (d.query('PRAGMA user_version').get() as { user_version: number }).user_version; d.close(); return v }
const firstCase = async (fx: MigrateFixture): Promise<string> => (await fx.env().files.list(fx.eventsRoot))[0]!.split('/')[0]!

async function withFixture(run: (fx: MigrateFixture, name: string) => Promise<void>): Promise<void> {
  const fx = await MigrateFixture.create()
  try {
    await new QueryBootstrap(fx.env().files, fx.eventsRoot, fx.dbPath).ensure({ refresh: false }, () => {})
    await run(fx, await firstCase(fx))
  } finally {
    rmSync(fx.pipelineDir, { recursive: true, force: true })
  }
}

for (const [label, command] of [['report', ReportCommand], ['view', ViewCommand]] as const) {
  test(`${label} brings a database from an older version up to date first, so its scores are not lost`, () => withFixture(async (fx, name) => {
    const old = new Database(fx.dbPath)
    old.run(`PRAGMA user_version = ${ForwardMigrator.LATEST - 1}`)
    old.close()
    const out = join(fx.pipelineDir, 'r.html')
    expect(await command.run([name, '--out', out], fx.env())).toBe(0)
    expect(version(fx.dbPath)).toBe(ForwardMigrator.LATEST)
    expect(shown(out).dbStats?.steps).toBeGreaterThan(0)
    expect(shown(out).health?.dbUnreadable).toBeUndefined()
  }))

  test(`${label} says so when the database cannot be read, in the terminal and in the page`, () => withFixture(async (fx, name) => {
    await Bun.write(fx.dbPath, 'this is not a database, it is a damaged file')
    const out = join(fx.pipelineDir, 'r.html')
    expect(await command.run([name, '--out', out], fx.env())).toBe(0)
    expect(shown(out).dbStats).toBeNull()
    expect(shown(out).health?.dbUnreadable).toContain('database')
    expect(fx.err.join('\n')).toContain('could not be brought up to date')
  }))
}

test('report builds the database when there is none yet', () => withFixture(async (fx, name) => {
  rmSync(fx.dbPath)
  expect(await ReportCommand.run([name, '--out', join(fx.pipelineDir, 'r.html')], fx.env())).toBe(0)
  expect(existsSync(fx.dbPath)).toBe(true)
}))

test('report never changes a database named with --db', () => withFixture(async (fx, name) => {
  const old = new Database(fx.dbPath)
  old.run(`PRAGMA user_version = ${ForwardMigrator.LATEST - 1}`)
  old.close()
  const out = join(fx.pipelineDir, 'r.html')
  expect(await ReportCommand.run([name, '--db', fx.dbPath, '--out', out], fx.env())).toBe(0)
  expect(version(fx.dbPath)).toBe(ForwardMigrator.LATEST - 1)
  expect(shown(out).health?.dbUnreadable).toContain('migrate')
}))
