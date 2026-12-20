import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import { EventLine } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { CountChecker } from './count-checker'
import { JsonlIngestor } from './jsonl-ingestor'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

const ROOT = '/events'

function line(id: string, session: string, c: string): string {
  return EventLine.serialize({
    v: 1, id, ts: 1_700_000_000_000, run_id: 'r', session_id: session, task_id: 't', case: c, stage: 'build', event_type: 'tool_call',
    raw_tool: 'Bash', command_head: 'bun', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
    tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 }, duration_ms: 1, commit_sha: '', source: 'live', approximate: false,
  }) + '\n'
}

async function setup(): Promise<{ files: MemoryFileStore; store: SqliteTrajectoryStore; dir: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'tm-cc-'))
  const store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
  const files = new MemoryFileStore()
  await files.write(`${ROOT}/a/s1.jsonl`, line('s1:0', 's1', 'a') + line('s1:1', 's1', 'a') + 'garbage\n')
  await files.write(`${ROOT}/b/s2.jsonl`, line('s2:0', 's2', 'b'))
  return { files, store, dir }
}

test('counts match after ingest; malformed lines are on neither side', async () => {
  const { files, store, dir } = await setup()
  await new JsonlIngestor(files, store, ROOT).ingestAll()
  const c = await new CountChecker(files, ROOT, DEFAULT_CONFIG).check(store)
  expect(c).toEqual({ sourceEvents: 3, sourceSessions: 2, dbSteps: 3, dbSessions: 2, ok: true })
  store.close()
  await rm(dir, { recursive: true, force: true })
})

test('an empty database against a full source is not ok', async () => {
  const { files, store, dir } = await setup()
  const c = await new CountChecker(files, ROOT, DEFAULT_CONFIG).check(store)
  expect(c.ok).toBe(false)
  expect(c.dbSteps).toBe(0)
  store.close()
  await rm(dir, { recursive: true, force: true })
})

test('entries with a slash in the name are skipped', async () => {
  const { files, store, dir } = await setup()
  const odd: MemoryFileStore = files
  const list = odd.list.bind(odd)
  odd.list = async (d: string) => (d === ROOT ? [...(await list(d)), '../x'] : list(d))
  await new JsonlIngestor(files, store, ROOT).ingestAll()
  expect((await new CountChecker(files, ROOT, DEFAULT_CONFIG).check(store)).ok).toBe(true)
  store.close()
  await rm(dir, { recursive: true, force: true })
})
