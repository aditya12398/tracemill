import { beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, statSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { FailureReporter } from '../monitoring/failure-reporter'
import { NodeFileStore } from '../node-file-store'
import type { CliEnv } from './cli-env'
import { StatusCacheCommand } from './status-cache-command'

const NOW = 1_700_100_000_000
let out: string[]
let err: string[]
let dir: string

beforeEach(() => {
  out = []
  err = []
  dir = mkdtempSync(join(tmpdir(), 'tm-statuscache-'))
})

const env = (files: CliEnv['files'], pipelineDir = dir): CliEnv => ({
  pipelineDir, eventsRoot: `${pipelineDir}/events`, out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => NOW,
})
const ev = (session: string, i: number, file: string): ProcessEvent => ({
  v: 1, id: `${session}:${i}`, ts: NOW - 1000 * i, run_id: 'r', session_id: session, task_id: 't1', case: 'demo', stage: 'build', event_type: 'tool_call',
  raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [file], actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
  tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 }, duration_ms: 5, commit_sha: '', source: 'live', approximate: false,
})

test('writes the cache with mode 0600 and prints wrote', async () => {
  const files = new NodeFileStore()
  for (let s = 0; s < 3; s++) {
    const text = [0, 1, 2].map((k) => EventLine.serialize(ev(`s${s}`, k * 2, 'src/a.ts')) + '\n' + EventLine.serialize(ev(`s${s}`, k * 2 + 1, 'src/a.ts')) + '\n').join('')
    await files.write(`${dir}/events/demo/s${s}.jsonl`, text)
  }
  expect(await StatusCacheCommand.run(['demo'], env(files))).toBe(0)
  const path = `${dir}/hotspot-ranks/demo.json`
  expect(out).toEqual([`wrote ${path} (1 files)`])
  expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ v: 1, case_name: 'demo', ranked: 1, files: { 'src/a.ts': { rank: 1, low: false } } })
})
test('no positional gives 2 and usage', async () => {
  expect(await StatusCacheCommand.run([], env(new MemoryFileStore()))).toBe(2)
  expect(err[0]).toContain('usage: statuscache <case>')
})
test('an empty case writes an empty cache', async () => {
  const files = new NodeFileStore()
  expect(await StatusCacheCommand.run(['nope'], env(files))).toBe(0)
  expect(JSON.parse(readFileSync(`${dir}/hotspot-ranks/nope.json`, 'utf8'))).toMatchObject({ ranked: 0, files: {} })
  expect(out[0]).toContain('(0 files)')
})
test('an unreadable database returns 1', async () => {
  const bad = join(dir, 'bad.db')
  await new NodeFileStore().write(bad, 'this is not a database')
  expect(await StatusCacheCommand.run(['demo', '--db', bad], env(new NodeFileStore()))).toBe(1)
  expect(err[0]).toStartWith('statuscache failed:')
})
test('the status line cache carries the notice suffix only when a notice exists', async () => {
  const files = new NodeFileStore()
  expect(await StatusCacheCommand.run(['nope'], env(files))).toBe(0)
  expect(JSON.parse(readFileSync(`${dir}/hotspot-ranks/nope.json`, 'utf8')).notice).toBeUndefined()
  await new FailureReporter(dir, () => NOW).report('ingest', new Error('disk full'))
  expect(await StatusCacheCommand.run(['nope'], env(files))).toBe(0)
  expect(JSON.parse(readFileSync(`${dir}/hotspot-ranks/nope.json`, 'utf8')).notice).toBe(' · import failed, see errors.log')
})
