import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import { CaseData } from './commands/case-data'
import type { CliEnv } from './commands/cli-env'
import { ImportCommand } from './commands/import-command'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'

const PIPE = '/pipe'
const ROOT = '/pipe/events'
const IN = '/in/log.jsonl'
const CASE = 'demo'
const LIMIT = 100 * 1024 * 1024
const LINE_MAX = 1024 * 1024
const SAMPLE = readFileSync(new URL('../docs/samples/import.jsonl', import.meta.url), 'utf8')

function harness(files: MemoryFileStore): { env: CliEnv; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  const env: CliEnv = {
    pipelineDir: PIPE,
    eventsRoot: ROOT,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files,
    now: () => 5000,
  }
  return { env, out, err }
}

function store(files: MemoryFileStore): EventStore {
  return new EventStore({ files, root: ROOT, config: DEFAULT_CONFIG, warn: () => {} })
}

async function runImport(files: MemoryFileStore, text: string | null, extra: string[] = [IN, '--case', CASE]): Promise<{ code: number; out: string[]; err: string[] }> {
  if (text !== null) await files.write(IN, text)
  const { env, out, err } = harness(files)
  const code = await ImportCommand.run(extra, env)
  return { code, out, err }
}

async function caseEvents(files: MemoryFileStore) {
  return store(files).readCase(CASE)
}

test('the sample file imports with exact counts', async () => {
  const files = new MemoryFileStore()
  const { code, out } = await runImport(files, SAMPLE)
  expect(code).toBe(0)
  expect(out).toEqual(['imported 15 events from 2 sessions into demo; 0 lines skipped'])
  expect((await caseEvents(files)).length).toBe(15)
})

test('importing the same file twice adds nothing', async () => {
  const files = new MemoryFileStore()
  await runImport(files, SAMPLE)
  const second = await runImport(files, SAMPLE)
  expect(second.code).toBe(0)
  expect(second.out.join('\n')).toContain('15 events were already there')
  expect((await caseEvents(files)).length).toBe(15)
})

test('a longer second file adds only the new events', async () => {
  const files = new MemoryFileStore()
  await runImport(files, SAMPLE)
  const extra = '{"harness":"toolx","session":"b1","ts":1900,"type":"prompt","text":"One more thing"}\n'
  const second = await runImport(files, SAMPLE + extra)
  expect(second.out).toEqual([
    'imported 1 events from 1 sessions into demo; 0 lines skipped',
    '15 events were already there',
  ])
  expect((await caseEvents(files)).length).toBe(16)
})

test('imported events read back with the harness set and a task id', async () => {
  const files = new MemoryFileStore()
  await runImport(files, SAMPLE)
  const events = await CaseData.events({ ...harness(files).env }, CASE, DEFAULT_CONFIG)
  expect(events.length).toBe(15)
  for (const e of events) {
    expect(e.harness).toBe('toolx')
    expect(e.task_id).not.toBe('')
    expect(e.session_id).toMatch(/^toolx-/)
  }
  const sessions = new Set(events.map((e) => e.session_id))
  expect([...sessions].sort()).toEqual(['toolx-a1', 'toolx-b1'])
})

test('a missing file prints cannot read and writes nothing', async () => {
  const files = new MemoryFileStore()
  const { code, err } = await runImport(files, null, ['/in/nope.jsonl', '--case', CASE])
  expect(code).toBe(1)
  expect(err).toEqual(['cannot read /in/nope.jsonl'])
  expect(await store(files).cases()).toEqual([])
})

test('a file over 100 MiB prints the size error and writes nothing', async () => {
  class LargeFileStore extends MemoryFileStore {
    async size(): Promise<number> {
      return LIMIT + 1
    }
  }
  const files = new LargeFileStore()
  await files.write(IN, SAMPLE)
  const { env, err } = harness(files)
  expect(await ImportCommand.run([IN, '--case', CASE], env)).toBe(1)
  expect(err).toEqual([`${IN} is over 100 MiB`])
  expect(await store(files).cases()).toEqual([])
})

test('an empty file prints no events found and writes nothing', async () => {
  const files = new MemoryFileStore()
  const { code, err } = await runImport(files, '')
  expect(code).toBe(1)
  expect(err).toEqual([`no events found in ${IN}: 0 lines skipped`])
  expect(await store(files).cases()).toEqual([])
})

test('a file with only skipped lines prints the skipped count and writes nothing', async () => {
  const files = new MemoryFileStore()
  const { code, err } = await runImport(files, 'not json\nnull\n')
  expect(code).toBe(1)
  expect(err).toEqual([`no events found in ${IN}: 2 lines skipped`])
  expect(await store(files).cases()).toEqual([])
})

test('wrong arguments and a bad case name print usage and exit 2', async () => {
  const files = new MemoryFileStore()
  await files.write(IN, SAMPLE)
  const { env, err } = harness(files)
  expect(await ImportCommand.run([IN], env)).toBe(2)
  expect(await ImportCommand.run([IN, '--case', '../x'], env)).toBe(2)
  expect(await ImportCommand.run([IN, '--case', CASE, 'extra'], env)).toBe(2)
  expect(err.length).toBe(3)
  expect(err[0]).toStartWith('usage: import')
  expect(await store(files).cases()).toEqual([])
})

test('a failed write prints the store warning and exits 1', async () => {
  class FullDisk extends MemoryFileStore {
    async append(): Promise<void> {
      throw new Error('disk full')
    }
  }
  const files = new FullDisk()
  const { code, err } = await runImport(files, SAMPLE)
  expect(code).toBe(1)
  expect(err).toEqual(['event log write failed: disk full'])
})

test('unusable lines are skipped and counted, the valid line is kept', async () => {
  const files = new MemoryFileStore()
  const big = JSON.stringify({ harness: 'toolx', session: 'x1', ts: 1, type: 'prompt', text: 'a'.repeat(LINE_MAX) })
  const valid = '{"harness":"toolx","session":"x1","ts":2,"type":"prompt","text":"ok"}'
  const text = [
    '{"harness":"claude-code","session":"x1","ts":1,"type":"prompt","text":"no"}',
    '{"harness":"toolx","session":"../x","ts":1,"type":"prompt","text":"no"}',
    big,
    'not json',
    'null',
    '[1,2]',
    valid,
  ].join('\n')
  const { code, out } = await runImport(files, text)
  expect(code).toBe(0)
  expect(out).toEqual(['imported 1 events from 1 sessions into demo; 6 lines skipped'])
  expect((await caseEvents(files)).length).toBe(1)
})

test('a pasted key in text, command and paths is not in the store', async () => {
  const files = new MemoryFileStore()
  const key = 'sk-FAKEFAKE12345678'
  const text = [
    `{"harness":"toolx","session":"k1","ts":1,"type":"prompt","text":"use ${key} please"}`,
    `{"harness":"toolx","session":"k1","ts":2,"type":"tool_call","tool":"bash","command":"${key} run"}`,
    `{"harness":"toolx","session":"k1","ts":3,"type":"tool_call","tool":"read","paths":["config/${key}.json"]}`,
  ].join('\n')
  const { code } = await runImport(files, text)
  expect(code).toBe(0)
  const raw = await files.read(`${ROOT}/${CASE}/toolx-k1.jsonl`)
  expect(raw).not.toBeNull()
  expect(raw ?? '').not.toContain('FAKEFAKE')
})

test('finished and problem_class keys are not stored', async () => {
  const files = new MemoryFileStore()
  const text = '{"harness":"toolx","session":"f1","ts":1,"type":"prompt","text":"hi","finished":true,"problem_class":"bugfix"}'
  const { code } = await runImport(files, text)
  expect(code).toBe(0)
  const raw = (await files.read(`${ROOT}/${CASE}/toolx-f1.jsonl`)) ?? ''
  expect(raw).not.toContain('"finished"')
  expect(raw).not.toContain('"problem_class"')
})
