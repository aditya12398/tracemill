import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { NodeFileStore } from '../node-file-store'
import type { CliEnv } from './cli-env'
import { FailureReporter } from '../monitoring/failure-reporter'
import { IngestCommand } from './ingest-command'

let dir = ''
let eventsRoot = ''
let pipelineDir = ''
let out: string[] = []
let err: string[] = []
let files: NodeFileStore

function makeEnv(): CliEnv {
  return {
    pipelineDir,
    eventsRoot,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files,
    now: () => 1_700_000_000_000,
  }
}

function sampleEvent(i: number): ProcessEvent {
  return {
    v: 1, id: `s1:${i}`, ts: 1_700_000_000_000 + i * 1000, run_id: 'r', session_id: 's1', task_id: 'T-1', case: 'demo',
    stage: 'Plan+build', event_type: 'tool_call', raw_tool: 'Read', command_head: '', command_sub: '',
    file_paths: ['/a/b.ts'], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
    tokens: { input: 10, output: 20, cache_read: 0, cache_write: 0 }, duration_ms: 100, commit_sha: '', source: 'live', approximate: false,
  }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tm-ingest-cmd-'))
  eventsRoot = join(dir, 'events')
  pipelineDir = join(dir, 'pipeline')
  out = []
  err = []
  files = new NodeFileStore()
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

test('ingest on a small tree prints progress and exits 0', async () => {
  const text = [0, 1, 2].map((i) => EventLine.serialize(sampleEvent(i)) + '\n').join('')
  await files.write(join(eventsRoot, 'demo', 's1.jsonl'), text)
  const code = await IngestCommand.run([], makeEnv(), { spawnRest: () => 12345 })
  expect(code).toBe(0)
  expect(err).toEqual([])
  expect(out.some((l) => l.includes('ingest: 1 of 1 files (100%)'))).toBe(true)
  const status = JSON.parse((await files.read(join(pipelineDir, 'ingest-status.json')))!)
  expect(status.state).toBe('done')
})

test('live pid in status file prints already running and exits 0 without starting a second run', async () => {
  await files.write(
    join(pipelineDir, 'ingest-status.json'),
    JSON.stringify({ state: 'running', pid: 4242, startedAt: 1, updatedAt: 2, filesDone: 3, filesTotal: 10, message: 'running' }),
  )
  const code = await IngestCommand.run([], makeEnv(), { isAlive: () => true, spawnRest: () => { throw new Error('must not spawn') } })
  expect(code).toBe(0)
  expect(out.some((l) => l.includes('already running') && l.includes('3 of 10 files'))).toBe(true)
})

test('stale pid in status file is ignored and ingest runs normally', async () => {
  await files.write(
    join(pipelineDir, 'ingest-status.json'),
    JSON.stringify({ state: 'running', pid: 999999, startedAt: 1, updatedAt: 2, filesDone: 1, filesTotal: 5, message: 'running' }),
  )
  await files.write(join(eventsRoot, 'demo', 's1.jsonl'), EventLine.serialize(sampleEvent(0)) + '\n')
  const code = await IngestCommand.run([], makeEnv(), { isAlive: () => false })
  expect(code).toBe(0)
  expect(out.some((l) => l.includes('ingest: 1 of 1 files (100%)'))).toBe(true)
  const status = JSON.parse((await files.read(join(pipelineDir, 'ingest-status.json')))!)
  expect(status.state).toBe('done')
})

/** every size read fails, so the import fails */
class FailingSizeStore extends NodeFileStore {
  constructor(private readonly message: string) { super() }
  override async size(): Promise<number> {
    throw new Error(this.message)
  }
}

test('a failed --wait import leaves one notice, and the next good import removes it', async () => {
  await files.write(join(eventsRoot, 'demo', 's1.jsonl'), EventLine.serialize(sampleEvent(0)) + '\n')
  const bad = new FailingSizeStore('disk read failed')
  expect(await IngestCommand.run(['--wait'], { ...makeEnv(), files: bad })).toBe(1)
  const failed = await FailureReporter.read(pipelineDir)
  expect(failed).toHaveLength(1)
  expect(failed[0]).toMatchObject({ source: 'ingest', message: 'disk read failed' })

  expect(await IngestCommand.run(['--wait'], makeEnv())).toBe(0)
  expect(await FailureReporter.read(pipelineDir)).toEqual([])
})

test('a failed background-budget import leaves a notice with the secret redacted', async () => {
  await files.write(join(eventsRoot, 'demo', 's1.jsonl'), EventLine.serialize(sampleEvent(0)) + '\n')
  const bad = new FailingSizeStore('read failed with key sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
  expect(await IngestCommand.run([], { ...makeEnv(), files: bad }, { spawnRest: () => 1 })).toBe(1)
  const notices = await FailureReporter.read(pipelineDir)
  expect(notices).toHaveLength(1)
  expect(notices[0].message).toContain('read failed with key')
  expect(notices[0].message).not.toContain('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
})

test('a reporter that cannot write does not change the exit code or the output of a failed import', async () => {
  await files.write(join(eventsRoot, 'demo', 's1.jsonl'), EventLine.serialize(sampleEvent(0)) + '\n')
  await mkdir(join(pipelineDir, 'notice.json'), { recursive: true })
  await mkdir(join(pipelineDir, 'errors.log'), { recursive: true })
  const bad = new FailingSizeStore('disk read failed')
  const code = await IngestCommand.run(['--wait'], { ...makeEnv(), files: bad })
  expect(code).toBe(1)
  expect(err).toEqual(['disk read failed'])
  expect(out).toEqual(['ingest: 1 of 1 files (100%)'])
})
