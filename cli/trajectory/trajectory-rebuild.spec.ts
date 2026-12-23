import { afterEach, beforeEach, expect, test } from 'bun:test'
import { appendFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import type { CliEnv } from '../commands/cli-env'
import { NodeFileStore } from '../node-file-store'
import type { AssignReport } from '../failure-modes/assign-report'
import { FailureModeAssigner } from '../failure-modes/failure-mode-assigner'
import { IngestorFactory } from './ingestor-factory'
import { MigrateFixture } from './migrate-fixture'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'
import { TrajectoryRebuild } from './trajectory-rebuild'

let root = ''
let out: string[] = []
let err: string[] = []

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tm-rebuild-'))
  out = []
  err = []
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

function env(): CliEnv {
  return {
    pipelineDir: root,
    eventsRoot: join(root, 'events'),
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files: new NodeFileStore(),
    now: () => 0,
  }
}

function event(i: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1, id: `s1:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: 'r1', session_id: 's1', task_id: 't1', case: 'case-0',
    stage: 'build', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: [],
    actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
    duration_ms: 5, commit_sha: '', source: 'live', approximate: false, ...over,
  }
}

/** one session: the same failing test run 4 times (a loop), then a permission denial */
function loopAndDenial(): ProcessEvent[] {
  return [
    event(0, { outcome: { status: 'fail' } }),
    event(1, { outcome: { status: 'fail' } }),
    event(2, { outcome: { status: 'fail' } }),
    event(3, { outcome: { status: 'fail' } }),
    event(4, { event_type: 'friction', friction_kind: 'permission_denial', command_head: 'git', command_sub: '', outcome: { status: 'fail' } }),
  ]
}

async function seed(events: ProcessEvent[]): Promise<void> {
  const dir = join(root, 'events', 'case-0')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 's1.jsonl'), events.map((e) => EventLine.serialize(e) + '\n').join(''))
}

function modes(mode: string): number {
  const s = new SqliteTrajectoryStore()
  s.open(join(root, 'trajectories.db'), { readonly: true })
  const n = s.stepsByMode(mode, 10).length
  s.close()
  return n
}

test('a loop and a permission denial get their failure modes after the rebuild; output says failure modes:', async () => {
  await seed(loopAndDenial())
  expect(await TrajectoryRebuild.run(env())).toBe(0)
  expect(modes('loop')).toBeGreaterThan(0)
  expect(modes('permission_denial')).toBeGreaterThan(0)
  expect(out.join('\n')).toContain('failure modes:')
})

test('a step an earlier version left behind: migrate takes it out, also after the data folder moved', async () => {
  await seed([])
  const log = join(root, 'events', 'case-0', 's1.backfill.jsonl')
  await writeFile(log, [event(0), event(1)].map((e) => EventLine.serialize(e) + '\n').join(''))
  expect(await TrajectoryRebuild.run(env())).toBe(0)
  const s = new SqliteTrajectoryStore()
  s.open(join(root, 'trajectories.db'))
  const left = s.stepsBySession('s1')[0]!
  s.upsertSteps([{ ...left, id: 's1:old', src_file: '/elsewhere/events/case-0/s1.backfill.jsonl' }])
  s.close()
  expect(await TrajectoryRebuild.run(env())).toBe(0)
  expect(out.join('\n')).toContain('database 2 steps')
})

test('a second rebuild marks 0 steps', async () => {
  await seed(loopAndDenial())
  expect(await TrajectoryRebuild.run(env())).toBe(0)
  out = []
  expect(await TrajectoryRebuild.run(env())).toBe(0)
  expect(out.join('\n')).toContain('0 steps marked')
})

test('the counts line and the exit code are unchanged on the fixture', async () => {
  await seed(loopAndDenial())
  expect(await TrajectoryRebuild.run(env())).toBe(0)
  const text = out.join('\n')
  expect(text).toContain('counts: source 5 events in 1 sessions, database 5 steps in 1 sessions')
  expect(text).not.toContain('MISMATCH')
  expect(out[out.length - 1]).toBe('done')
  expect(err).toEqual([])
})

test('an assigner that throws: exit 1, its message on err, the counts line already printed', async () => {
  await seed(loopAndDenial())
  const broken = { assignAll: (_ids: string[]): AssignReport => { throw new Error('assigner broke') } }
  expect(await TrajectoryRebuild.run(env(), undefined, broken)).toBe(1)
  expect(err.join('\n')).toContain('assigner broke')
  expect(out.join('\n')).toContain('counts: source 5 events in 1 sessions')
})

test('100,000 steps in one session: the assignment finishes in under 5,000 ms', async () => {
  const events = Array.from({ length: 100000 }, (_, i) =>
    i % 1000 < 4 ? event(i, { outcome: { status: 'fail' } }) : event(i, { raw_tool: 'Read', command_head: '', command_sub: '', file_paths: [`/p/f${i % 50}.ts`] }))
  await seed(events)
  let elapsed = -1
  const timed = {
    assignAll: (ids: string[]): AssignReport => {
      const s = new SqliteTrajectoryStore()
      s.open(join(root, 'trajectories.db'))
      const started = performance.now()
      try {
        return new FailureModeAssigner(s).assignAll(ids)
      } finally {
        elapsed = performance.now() - started
        s.close()
      }
    },
  }
  expect(await TrajectoryRebuild.run(env(), undefined, timed)).toBe(0)
  console.log(`100k steps assigned in ${Math.round(elapsed)} ms`)
  expect(elapsed).toBeGreaterThanOrEqual(0)
  expect(elapsed).toBeLessThan(5000)
}, 120000)

test('damaged values, a stray file and a cut backup do not stop an import', async () => {
  const fx = await MigrateFixture.create()
  const line = (o: object): string => JSON.stringify({ v: 1, id: 'z:1', ts: 1_700_000_000_000, session_id: 'z', event_type: 'tool_call', raw_tool: 'Read', case: 'zz', ...o })
  await mkdir(join(fx.eventsRoot, 'zz'))
  await writeFile(join(fx.eventsRoot, '.DS_Store'), 'x')
  await writeFile(join(fx.eventsRoot, 'zz', 'z.jsonl'), [line({ file_paths: [1, 'a.ts'] }), line({ id: 'z:2', actor: { kind: {} } }), line({ id: 'z:3', ts: 1e300 }), line({ id: 'z:4', tokens: { input: 'x', output: {} } })].join('\n') + '\n')
  expect(await TrajectoryRebuild.run(fx.env())).toBe(0)
  expect(fx.out.join('\n')).toContain('source 203 events in 4 sessions, database 203 steps in 4 sessions')
})

test('a session that writes during the import is not a mismatch', async () => {
  const fx = await MigrateFixture.create()
  const env = fx.env()
  let n = 0
  const log = join(fx.eventsRoot, 'case-0', 'live.jsonl')
  const grow = setInterval(() => { n += 1; appendFileSync(log, `${JSON.stringify({ v: 1, id: `live:${n}`, ts: 1_700_000_000_000 + n, session_id: 'live', event_type: 'tool_call', raw_tool: 'Read', case: 'case-0' })}\n`) }, 1)
  try {
    expect(await TrajectoryRebuild.run(env)).toBe(0)
  } finally {
    clearInterval(grow)
  }
  expect(n).toBeGreaterThan(0)
})

test('steps missing from the database are a mismatch, also while a session writes', async () => {
  const fx = await MigrateFixture.create()
  const log = join(fx.eventsRoot, 'case-0', 'live.jsonl')
  let n = 0
  const line = (): void => { n += 1; appendFileSync(log, `${JSON.stringify({ v: 1, id: `live:${n}`, ts: 1_700_000_000_000 + n, session_id: 'live', event_type: 'tool_call', raw_tool: 'Read', case: 'case-0' })}\n`) }
  line()
  const env = fx.env()
  const db = new SqliteTrajectoryStore()
  db.open(fx.dbPath)
  const real = IngestorFactory.create(env, db)
  let passes = 0
  // an import that loses 50 steps the first time, beside a session that never stops writing
  const lossy = { ingestAll: async () => {
    const r = await real.ingestAll()
    if (passes++ === 0) db.deleteSteps(db.stepIds().filter((id) => !id.startsWith('live')).slice(0, 50))
    line()
    return r
  } }
  expect(await TrajectoryRebuild.run(env, lossy as never)).toBe(1)
  expect(fx.out.join('\n')).toContain('MISMATCH')
  db.close()
})
