import { expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { BudgetedIngest, type IngestStatus } from './budgeted-ingest'
import type { Ingestor, IngestOptions, IngestReport } from './ingestor'

const STATUS_PATH = '/pipeline/ingest-status.json'

class FakeIngestor implements Ingestor {
  constructor(
    private readonly steps: { ms: number; file: string; chunkCheck?: boolean }[],
    private readonly advance: (ms: number) => void,
    private readonly failWith?: Error,
  ) {}

  async ingestAll(onProgress?: (done: number, total: number, file: string) => void, options?: IngestOptions): Promise<IngestReport> {
    if (this.failWith) throw this.failWith
    const total = this.steps.length
    let done = 0
    for (const s of this.steps) {
      if (options?.shouldStop?.()) {
        return { files: total, skipped: 0, lines: done, malformed: 0, steps: done, tasks: 0, stopped: true }
      }
      this.advance(s.ms)
      done++
      onProgress?.(done, total, s.file)
    }
    return { files: total, skipped: 0, lines: done, malformed: 0, steps: done, tasks: 0 }
  }
}

async function readStatus(files: MemoryFileStore): Promise<IngestStatus> {
  return JSON.parse((await files.read(STATUS_PATH))!) as IngestStatus
}

test('fast run returns done, writes done status, and never calls spawnRest', async () => {
  let clock = 1000
  const files = new MemoryFileStore()
  let spawned = 0
  const lines: string[] = []
  const b = new BudgetedIngest({
    ingestor: new FakeIngestor([{ ms: 100, file: 'a.jsonl' }, { ms: 100, file: 'b.jsonl' }], (ms) => { clock += ms }),
    statusPath: STATUS_PATH,
    budgetMs: 30_000,
    probeMs: 3_000,
    now: () => clock,
    spawnRest: () => { spawned++; return 999 },
    files,
    print: (s) => lines.push(s),
  })
  const outcome = await b.run()
  expect(outcome.kind).toBe('done')
  expect(spawned).toBe(0)
  const st = await readStatus(files)
  expect(st.state).toBe('done')
  expect(st.filesDone).toBe(2)
  expect(st.filesTotal).toBe(2)
})

test('run projected over budget at probeMs stops, spawns once, returns background', async () => {
  let clock = 0
  const files = new MemoryFileStore()
  let spawned = 0
  const lines: string[] = []
  // 10 files, 1st takes 4000ms => projected 40000ms > 30000ms at probeMs=3000
  const steps = Array.from({ length: 10 }, (_, i) => ({ ms: 4000, file: `s${i}.jsonl` }))
  const b = new BudgetedIngest({
    ingestor: new FakeIngestor(steps, (ms) => { clock += ms }),
    statusPath: STATUS_PATH,
    budgetMs: 30_000,
    probeMs: 3_000,
    now: () => clock,
    spawnRest: () => { spawned++; return 4242 },
    files,
    print: (s) => lines.push(s),
  })
  const outcome = await b.run()
  expect(outcome.kind).toBe('background')
  expect(spawned).toBe(1)
  if (outcome.kind === 'background') {
    expect(outcome.status.pid).toBe(4242)
    expect(outcome.status.filesDone).toBe(1)
    expect(outcome.status.filesTotal).toBe(10)
    expect(outcome.status.state).toBe('running')
  }
  const st = await readStatus(files)
  expect(st.pid).toBe(4242)
  expect(st.filesDone).toBe(1)
  expect(lines.some((l) => l.includes('first import is large') && l.includes('bun cli/main.ts ingest'))).toBe(true)
})

test('run on pace that crosses budgetMs stops and spawns background child', async () => {
  let clock = 0
  const files = new MemoryFileStore()
  let spawned = 0
  // 5 files * 6500ms: at file 1 elapsed=6500 -> projected=32500 > 30000; test budgetMs directly with large probeMs
  const steps = Array.from({ length: 5 }, (_, i) => ({ ms: 10_000, file: `s${i}.jsonl` }))
  const b = new BudgetedIngest({
    ingestor: new FakeIngestor(steps, (ms) => { clock += ms }),
    statusPath: STATUS_PATH,
    budgetMs: 25_000,
    probeMs: 100_000,
    now: () => clock,
    spawnRest: () => { spawned++; return 777 },
    files,
    print: () => {},
  })
  const outcome = await b.run()
  expect(outcome.kind).toBe('background')
  expect(spawned).toBe(1)
  expect((await readStatus(files)).filesDone).toBe(3)
})

test('ingestAll throwing sets status failed with redacted message cut to 300 chars and rethrows', async () => {
  const files = new MemoryFileStore()
  const secret = 'sk-ant-api03-SECRETTOKENVALUE1234567890'
  const longMsg = `boom ${secret} ${'x'.repeat(400)}`
  const b = new BudgetedIngest({
    ingestor: new FakeIngestor([], () => {}, new Error(longMsg)),
    statusPath: STATUS_PATH,
    budgetMs: 30_000,
    probeMs: 3_000,
    now: () => 5000,
    spawnRest: () => 1,
    files,
    print: () => {},
  })
  await expect(b.run()).rejects.toThrow('boom')
  const st = await readStatus(files)
  expect(st.state).toBe('failed')
  expect(st.message.length).toBeLessThanOrEqual(300)
  expect(st.message).not.toContain('SECRETTOKENVALUE1234567890')
})

test('progress lines are printed at most once per second of fake time', async () => {
  let clock = 0
  const files = new MemoryFileStore()
  const lines: string[] = []
  // 10 files * 300ms = 3000ms total
  const steps = Array.from({ length: 10 }, (_, i) => ({ ms: 300, file: `s${i}.jsonl` }))
  const b = new BudgetedIngest({
    ingestor: new FakeIngestor(steps, (ms) => { clock += ms }),
    statusPath: STATUS_PATH,
    budgetMs: 30_000,
    probeMs: 10_000,
    now: () => clock,
    spawnRest: () => 1,
    files,
    print: (s) => lines.push(s),
  })
  await b.run()
  const progressLines = lines.filter((l) => l.startsWith('ingest: '))
  expect(progressLines.length).toBeGreaterThanOrEqual(1)
  expect(progressLines.length).toBeLessThanOrEqual(4)
})
