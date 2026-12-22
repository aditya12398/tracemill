import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { JsonlIngestor } from './jsonl-ingestor'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

const ROOT = '/events'
const CASE = 'case-a'
const FOLDER = `${ROOT}/${CASE}`
const LIVE = `${FOLDER}/s1.jsonl`
const BACKFILL = `${FOLDER}/s1.backfill.jsonl`

let dir = ''
let store: SqliteTrajectoryStore
let files: MemoryFileStore
let ing: JsonlIngestor

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-ingest-'))
  store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
  files = new MemoryFileStore()
  ing = new JsonlIngestor(files, store, ROOT)
})

afterEach(async () => {
  store.close()
  await rm(dir, { recursive: true, force: true })
})

function ev(i: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1, id: `s1:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: 'r1', session_id: 's1', task_id: 't1', case: CASE,
    stage: 'build', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: [],
    actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
    duration_ms: 5, commit_sha: '', source: 'live', approximate: false,
    ...over,
  }
}

function lines(events: ProcessEvent[]): string {
  return events.map((e) => EventLine.serialize(e) + '\n').join('')
}

test('3 events in one live file: 3 steps and the cursor is at the file end', async () => {
  await files.write(LIVE, lines([ev(0), ev(1), ev(2)]))
  const report = await ing.ingestAll()
  expect(report.steps).toBe(3)
  expect(report.files).toBe(1)
  expect(store.countSteps()).toBe(3)
  const size = await files.size(LIVE)
  expect(store.cursor(LIVE)?.offset).toBe(size)
  expect(store.cursor(LIVE)?.size).toBe(size)
})

test('second run with no change skips the file and leaves counts unchanged', async () => {
  await files.write(LIVE, lines([ev(0), ev(1), ev(2)]))
  await ing.ingestAll()
  const report = await ing.ingestAll()
  expect(report.skipped).toBe(1)
  expect(store.countSteps()).toBe(3)
})

test('appended events: only the 2 new lines are parsed', async () => {
  await files.write(LIVE, lines([ev(0), ev(1), ev(2)]))
  await ing.ingestAll()
  await files.append(LIVE, lines([ev(3), ev(4)]))
  const parse = spyOn(EventLine, 'parse')
  try {
    await ing.ingestAll()
    expect(parse.mock.calls.length).toBe(2)
  } finally {
    parse.mockRestore()
  }
  expect(store.countSteps()).toBe(5)
})

test('partial last line is not ingested until its newline arrives', async () => {
  const full = lines([ev(0), ev(1), ev(2)])
  await files.write(LIVE, full.slice(0, -20))
  await ing.ingestAll()
  expect(store.countSteps()).toBe(2)
  await files.append(LIVE, full.slice(-20))
  await ing.ingestAll()
  expect(store.countSteps()).toBe(3)
})

test('malformed lines are counted and valid lines around them still ingest', async () => {
  await files.write(LIVE, lines([ev(0)]) + '{\n' + '[]\n' + 'null\n' + 'garbage here\n' + lines([ev(1)]))
  const report = await ing.ingestAll()
  expect(report.malformed).toBe(4)
  expect(report.lines).toBe(6)
  expect(report.steps).toBe(2)
  expect(store.countSteps()).toBe(2)
})

test('live and backfill copies of one event give one row, with the empty field filled', async () => {
  await files.write(LIVE, lines([ev(0, { actor: { kind: 'main' }, tokens: { input: 1, output: 0, cache_read: 0, cache_write: 0 } })]))
  await files.write(BACKFILL, lines([ev(0, { source: 'backfill', actor: { kind: 'main', model: 'haiku' }, tokens: { input: 1, output: 50, cache_read: 0, cache_write: 0 } })]))
  await ing.ingestAll()
  expect(store.countSteps()).toBe(1)
  const row = store.stepsBySession('s1')[0]!
  expect(row.model).toBe('haiku')
  expect(row.tokens_out).toBe(50)
})

test('rotated segment of events already in the live file adds no rows; alone, its rows are added', async () => {
  await files.write(LIVE, lines([ev(0), ev(1), ev(2)]))
  await ing.ingestAll()
  await files.write(`${FOLDER}/s1.1.jsonl`, lines([ev(0), ev(1)]))
  await files.gzip(`${FOLDER}/s1.1.jsonl`, `${FOLDER}/s1.1.jsonl.gz`)
  await ing.ingestAll()
  expect(store.countSteps()).toBe(3)

  const other = new SqliteTrajectoryStore()
  other.open(join(dir, 'other.db'))
  try {
    const alone = new MemoryFileStore()
    await alone.write(`${FOLDER}/s1.1.jsonl`, lines([ev(0), ev(1)]))
    await alone.gzip(`${FOLDER}/s1.1.jsonl`, `${FOLDER}/s1.1.jsonl.gz`)
    await new JsonlIngestor(alone, other, ROOT).ingestAll()
    expect(other.countSteps()).toBe(2)
  } finally {
    other.close()
  }
})

test('file replaced by a different, larger file: all its new ids are ingested', async () => {
  await files.write(LIVE, lines([ev(0), ev(1), ev(2)]))
  await ing.ingestAll()
  await files.write(LIVE, lines([ev(10), ev(11), ev(12), ev(13), ev(14)]))
  await ing.ingestAll()
  expect(store.countSteps()).toBe(8)
})

test('file that shrinks is read again from byte 0; ids already present are untouched', async () => {
  await files.write(LIVE, lines([ev(0), ev(1), ev(2)]))
  await ing.ingestAll()
  await files.write(LIVE, lines([ev(0)]))
  const parse = spyOn(EventLine, 'parse')
  let report
  try {
    report = await ing.ingestAll()
    expect(parse.mock.calls.length).toBe(1)
  } finally {
    parse.mockRestore()
  }
  expect(report!.lines).toBe(1)
  expect(store.countSteps()).toBe(3)
  expect(store.cursor(LIVE)?.offset).toBe(await files.size(LIVE))
})

test('a crash on the second chunk commits only the first chunk; a later run reaches 6000', async () => {
  class Flaky extends SqliteTrajectoryStore {
    calls = 0
    throwOnCall = 2
    override upsertSteps(rows: Parameters<SqliteTrajectoryStore['upsertSteps']>[0]): void {
      this.calls++
      if (this.calls === this.throwOnCall) throw new Error('disk full')
      super.upsertSteps(rows)
    }
  }
  const flaky = new Flaky()
  flaky.open(join(dir, 'flaky.db'))
  try {
    await files.write(LIVE, lines(Array.from({ length: 6000 }, (_, i) => ev(i))))
    const crashing = new JsonlIngestor(files, flaky, ROOT)
    await expect(crashing.ingestAll()).rejects.toThrow('disk full')
    expect(flaky.cursor(LIVE)).toBeNull()
    expect(flaky.countSteps()).toBe(5000)

    flaky.throwOnCall = -1
    await new JsonlIngestor(files, flaky, ROOT).ingestAll()
    expect(flaky.countSteps()).toBe(6000)
  } finally {
    flaky.close()
  }
})

test('a secret in an old log line is redacted before it reaches the row', async () => {
  const secret = 'sk-ant-api03-ABCDEFGHIJKLMNOPQRST'
  await files.write(LIVE, lines([ev(0, { intent: `key ${secret}`, command_sub: secret })]))
  await ing.ingestAll()
  const row = store.stepsBySession('s1')[0]!
  expect(JSON.stringify(row)).not.toContain('sk-ant-api03-')
  expect(JSON.stringify(row)).not.toContain('ABCDEFGHIJKLMNOPQRST')
  expect(row.files).toEqual([])
})

test('empty root and a zero-byte file report no steps, lines, malformed or skipped, and no error', async () => {
  expect(await ing.ingestAll()).toEqual({ files: 0, skipped: 0, lines: 0, malformed: 0, steps: 0, tasks: expect.any(Number) })
  await files.write(LIVE, '')
  const report = await ing.ingestAll()
  expect(report).toEqual({ files: 1, skipped: 0, lines: 0, malformed: 0, steps: 0, tasks: expect.any(Number) })
  expect(store.countSteps()).toBe(0)
})

test('100,000 lines ingest in one run', async () => {
  await files.write(LIVE, lines(Array.from({ length: 100_000 }, (_, i) => ev(i))))
  const t0 = performance.now()
  const report = await ing.ingestAll()
  const ms = performance.now() - t0
  console.log(`INGEST 100000 lines in ${ms.toFixed(0)}ms`)
  expect(report.steps).toBe(100_000)
  expect(store.countSteps()).toBe(100_000)
  expect(ms).toBeLessThan(30_000)
}, 60_000)

test('onProgress is called once per file with increasing done', async () => {
  await files.write(`${ROOT}/case-a/s1.jsonl`, lines([ev(0)]))
  await files.write(`${ROOT}/case-a/s2.jsonl`, lines([ev(1)]))
  await files.write(`${ROOT}/case-b/s1.backfill.jsonl`, lines([ev(2)]))
  const calls: [number, number, string][] = []
  await ing.ingestAll((done, total, file) => calls.push([done, total, file]))
  expect(calls.map((c) => c[0])).toEqual([1, 2, 3])
  expect(calls.every((c) => c[1] === 3)).toBe(true)
  expect(calls.map((c) => c[2]).sort()).toEqual([
    `${ROOT}/case-a/s1.jsonl`, `${ROOT}/case-a/s2.jsonl`, `${ROOT}/case-b/s1.backfill.jsonl`,
  ])
})

test('a file whose read throws is counted skipped and the rest still ingest', async () => {
  class OneBad extends MemoryFileStore {
    override async read(path: string): Promise<string | null> {
      if (path.endsWith('bad.jsonl')) throw new Error('EIO')
      return super.read(path)
    }
  }
  const bad = new OneBad()
  await bad.write(`${FOLDER}/bad.jsonl`, lines([ev(0)]))
  await bad.write(LIVE, lines([ev(1), ev(2)]))
  const report = await new JsonlIngestor(bad, store, ROOT).ingestAll()
  expect(report.skipped).toBe(1)
  expect(store.countSteps()).toBe(2)
})

test('when every file fails to read, the last error is thrown', async () => {
  class AllBad extends MemoryFileStore {
    override async read(): Promise<string | null> {
      throw new Error('EIO')
    }
  }
  const bad = new AllBad()
  await bad.write(LIVE, lines([ev(0)]))
  await expect(new JsonlIngestor(bad, store, ROOT).ingestAll()).rejects.toThrow('EIO')
})

test('secrets in an old log line (raw_tool, command_head, file path, model, agent_type) never reach the row', async () => {
  const sk = 'sk-ant-api03-ABCDEFGHIJKLMNOPQRST'
  const gh = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  // written as raw JSON: EventLine.serialize would redact these fields before they reach a file
  const old = { ...ev(0), raw_tool: sk, command_head: gh, file_paths: [`/a/${gh}.ts`], actor: { kind: 'agent', agent_type: sk, model: gh } }
  await files.write(LIVE, JSON.stringify(old) + '\n')
  await ing.ingestAll()
  const row = store.stepsBySession('s1')[0]!
  const text = JSON.stringify(row)
  expect(store.countSteps()).toBe(1)
  expect(text).not.toContain('ABCDEFGHIJKLMNOPQRST')
  expect(text).not.toContain('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
})

test('shouldStop returning true after the first file leaves stopped: true and a second run finishes with equal totals', async () => {
  await files.write(`${ROOT}/case-a/s1.jsonl`, lines([ev(0), ev(1)]))
  await files.write(`${ROOT}/case-a/s2.jsonl`, lines([ev(2), ev(3)]))
  let stop = false
  const first = await ing.ingestAll((done) => { if (done === 1) stop = true }, { shouldStop: () => stop })
  expect(first.stopped).toBe(true)
  expect(first.steps).toBe(2)
  expect(store.countSteps()).toBe(2)

  const second = await ing.ingestAll()
  expect(second.stopped).toBeUndefined()
  expect(second.steps).toBe(2)
  expect(store.countSteps()).toBe(4)
})

test('shouldStop returning true inside a 6,000-row file stops at a 5,000 chunk with the cursor at that chunk', async () => {
  const raw = lines(Array.from({ length: 6000 }, (_, i) => ev(i)))
  await files.write(LIVE, raw)
  let chunkChecks = 0
  const first = await ing.ingestAll(undefined, { shouldStop: () => ++chunkChecks >= 3 })
  // check 1: before file s1.jsonl; check 2: before chunk 0; check 3: before chunk 1 (after 5,000 rows committed)
  expect(first.stopped).toBe(true)
  expect(first.steps).toBe(5000)
  expect(store.countSteps()).toBe(5000)
  const cur = store.cursor(LIVE)
  expect(cur).not.toBeNull()
  expect(cur!.offset).toBeGreaterThan(0)
  expect(cur!.offset).toBeLessThan(raw.length)

  const second = await ing.ingestAll()
  expect(second.steps).toBe(1000)
  expect(store.countSteps()).toBe(6000)
  expect(store.cursor(LIVE)?.offset).toBe(Buffer.byteLength(raw, 'utf8'))
})

test('a rewritten import that leaves a step out: the step leaves the database', async () => {
  await files.write(BACKFILL, lines([ev(0), ev(1), ev(2)]))
  await ing.ingestAll()
  await files.write(BACKFILL, lines([ev(0), ev(2)]))
  await ing.ingestAll()
  expect(store.stepIds()).toEqual(['s1:0', 's1:2'])
})

test('a step the rewritten import leaves out stays when another log of the session holds it', async () => {
  await files.write(BACKFILL, lines([ev(0), ev(1)]))
  await ing.ingestAll()
  await files.write(LIVE, lines([ev(1)]))
  await files.write(`${FOLDER}/s1.1.jsonl`, lines([ev(3)]))
  await files.gzip(`${FOLDER}/s1.1.jsonl`, `${FOLDER}/s1.1.jsonl.gz`)
  await files.write(BACKFILL, lines([ev(3, { source: 'backfill' })]))
  await ing.ingestAll()
  expect(store.stepIds()).toEqual(['s1:1', 's1:3'])
})

test('an import rewritten with the same first line and more steps is read whole: nothing lost, nothing left behind', async () => {
  await files.write(BACKFILL, lines([ev(1), ev(2), ev(3)]))
  await ing.ingestAll()
  await files.write(BACKFILL, lines([ev(1), ev(3), ev(4), ev(5), ev(6)]))
  await ing.ingestAll()
  expect(store.stepIds()).toEqual(['s1:1', 's1:3', 's1:4', 's1:5', 's1:6'])
})

test('a large import stopped half way goes on where it was, and still drops what it no longer holds', async () => {
  await files.write(BACKFILL, lines([ev(9000), ev(9001)]))
  await ing.ingestAll()
  await files.write(BACKFILL, lines(Array.from({ length: 6000 }, (_, i) => ev(i))))
  let asked = 0
  const report = await ing.ingestAll(undefined, { shouldStop: () => ++asked > 2 })
  expect(report.stopped).toBe(true)
  expect((await ing.ingestAll()).lines).toBe(1000)
  expect(store.countSteps()).toBe(6000)
})
