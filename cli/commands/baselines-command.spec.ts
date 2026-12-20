import { afterEach, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { EventLine } from '../../hooks/process/event'
import { MigrateFixture } from '../trajectory/migrate-fixture'
import { BaselineFixture } from '../trajectory/baselines/baseline-fixture'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { BaselinesCommand } from './baselines-command'
import { MigrateCommand } from './migrate-command'
import { ev, task } from '../trajectory/task-fixture'

const dirs: string[] = []
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }) })

test('on a migrated database with 2 sessions: counts line, low confidence line, exit 0', async () => {
  const fx = await MigrateFixture.create(false)
  dirs.push(fx.pipelineDir)
  const events = [...BaselineFixture.threeTasks('sa'), ...task({ session: 'sb', task: 'T-1', prompt: 'add a', edits: 1, t0: 1000 })]
  await mkdir(join(fx.eventsRoot, 'case-a'), { recursive: true })
  for (const s of ['sa', 'sb']) {
    const lines = events.filter((e) => e.session_id === s).map((e) => EventLine.serialize(ev({ ...e, case: 'case-a' })) + '\n')
    await writeFile(join(fx.eventsRoot, 'case-a', `${s}.jsonl`), lines.join(''))
  }
  expect(await MigrateCommand.run([], fx.env())).toBe(0)
  fx.out.length = 0
  expect(await BaselinesCommand.run([], fx.env())).toBe(0)
  const out = fx.out.join('\n')
  expect(out).toMatch(/baselines: 2 of 2 sessions/)
  expect(out).toMatch(/tasks 4, evidence links \d+, files \d+, types \d+/)
  expect(out).toContain('low confidence: correction, loop, rework')
  const s = new SqliteTrajectoryStore()
  s.open(fx.dbPath, { readonly: true })
  expect(s.baselineTasks().length).toBe(4)
  s.close()
})

test('a missing database prints no database: run migrate and exits 2, creating nothing', async () => {
  const fx = await MigrateFixture.create(false)
  dirs.push(fx.pipelineDir)
  expect(await BaselinesCommand.run([], fx.env())).toBe(2)
  expect(fx.err.join('\n')).toContain('no database: run migrate')
  expect(existsSync(fx.dbPath)).toBe(false)
})
