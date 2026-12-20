import { beforeEach, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { HotspotFormatter } from '../hotspots/hotspot-formatter'
import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { Mulberry32 } from '../hotspots/mulberry32'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import type { CliEnv } from './cli-env'
import { HotspotsCommand } from './hotspots-command'

const ROOT = '/events'
const NOW = 1_700_100_000_000

let files: MemoryFileStore
let out: string[]
let err: string[]
let db: string

beforeEach(() => {
  files = new MemoryFileStore()
  out = []
  err = []
  db = join(mkdtempSync(join(tmpdir(), 'tm-hotcmd-')), 'trajectories.db')
})

function env(): CliEnv {
  return { pipelineDir: '/pipeline', eventsRoot: ROOT, out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => NOW }
}

function ev(session: string, i: number, file: string, fail: boolean, caseName = 'demo'): ProcessEvent {
  return {
    v: 1, id: `${session}:${i}:${file}`, ts: NOW - 1000 * i, run_id: 'r', session_id: session, task_id: 't1', case: caseName,
    stage: 'build', event_type: 'tool_call', raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [file],
    actor: { kind: 'main' }, intent: '', outcome: { status: fail ? 'fail' : 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
    duration_ms: 5, commit_sha: '', source: 'live', approximate: false,
  }
}

async function seed(sessions: number, filesN: number, fails: (s: number, f: number, k: number) => boolean, caseName = 'demo'): Promise<void> {
  for (let s = 0; s < sessions; s++) {
    const events: ProcessEvent[] = []
    for (let f = 0; f < filesN; f++) for (let k = 0; k < 2; k++) events.push(ev(`s${s}`, f * 2 + k, `src/f${f}.ts`, fails(s, f, k), caseName))
    await files.write(`${ROOT}/${caseName}/s${s}.jsonl`, events.map((e) => EventLine.serialize(e) + '\n').join(''))
  }
}

test('H-02: ingests first and prints the header and file lines', async () => {
  await seed(3, 4, (_s, f) => f === 0)
  expect(await HotspotsCommand.run(['demo', '--db', db], env())).toBe(0)
  expect(out[0]).toBe('Hotspots for demo (all): 4 ranked of 4 files')
  expect(out[1]).toContain('#1 src/f0.ts  1 per touch')
  expect(err.some((l) => l.startsWith('building the trajectory database'))).toBe(true)
  err.length = 0
  out.length = 0
  expect(await HotspotsCommand.run(['demo', '--db', db], env())).toBe(0)
  expect(err).toEqual([])
})

test('H-02: the JSON output equals the ranker report on the same inputs', async () => {
  await seed(4, 5, (s, f) => f === s % 5)
  expect(await HotspotsCommand.run(['demo', '--db', db, '--format', 'json'], env())).toBe(0)
  const source = new SqliteHotspotSource(db)
  const expected = JSON.parse(HotspotFormatter.json(HotspotRanker.rank(source, 'demo', 'all', NOW, 20)))
  source.close()
  expect(JSON.parse(out.join('\n'))).toEqual(expected)
})

test('the text output has at most --limit file lines', async () => {
  await seed(3, 6, () => false)
  expect(await HotspotsCommand.run(['demo', '--db', db, '--limit', '2'], env())).toBe(0)
  expect(out.filter((l) => l.startsWith('#')).length).toBe(2)
})

test('no positional gives 2 and the usage', async () => {
  expect(await HotspotsCommand.run([], env())).toBe(2)
  expect(err[0]).toContain('usage: hotspots <case>')
  expect(await HotspotsCommand.run(['a', 'b'], env())).toBe(2)
})

test('invalid flag values give 2', async () => {
  for (const args of [['--window', 'yearly'], ['--limit', '0'], ['--limit', 'abc'], ['--limit', '1001'], ['--format', 'xml'], ['--check', 'other']]) {
    err.length = 0
    expect(await HotspotsCommand.run(['demo', '--db', db, ...args], env())).toBe(2)
    expect(err.length).toBe(1)
  }
})

test('an unknown case prints the nothing recorded line and returns 0', async () => {
  await seed(3, 3, () => false)
  expect(await HotspotsCommand.run(['nope', '--db', db], env())).toBe(0)
  expect(out).toEqual(['No hotspots yet for nope: nothing recorded.'])
})

test('a hostile case name returns 0 and leaves the tables', async () => {
  await seed(3, 3, () => false)
  expect(await HotspotsCommand.run(["'; DROP TABLE step;--", '--db', db], env())).toBe(0)
  expect(out).toEqual(["No hotspots yet for '; DROP TABLE step;--: nothing recorded."])
  out.length = 0
  expect(await HotspotsCommand.run(['demo', '--db', db], env())).toBe(0)
  expect(out[0]).toContain('3 ranked of 3 files')
})

test('H-03: --check stability returns 0 on a stable set', async () => {
  await seed(8, 12, (_s, f) => f < 5)
  expect(await HotspotsCommand.run(['demo', '--db', db, '--check', 'stability'], env())).toBe(0)
  expect(out).toEqual(['Stability: mean top-5 overlap 100% over 100 resamples (passed)'])
})

test('H-03: --check stability returns 1 on a noisy set and JSON gives the result', async () => {
  const rnd = new Mulberry32(11)
  const table = Array.from({ length: 8 }, () => Array.from({ length: 20 }, () => [rnd.next() < 0.4, rnd.next() < 0.4]))
  await seed(8, 20, (s, f, k) => table[s]![f]![k]!)
  expect(await HotspotsCommand.run(['demo', '--db', db, '--check', 'stability'], env())).toBe(1)
  expect(out[0]).toContain('(below 80%)')
  out.length = 0
  expect(await HotspotsCommand.run(['demo', '--db', db, '--check', 'stability', '--format', 'json'], env())).toBe(1)
  expect(JSON.parse(out.join('\n'))).toMatchObject({ resamples: 100, passed: false })
})

test('an unreadable database path gives 1 and a hotspots failed line', async () => {
  expect(await HotspotsCommand.run(['demo', '--db', '/dev/null/x.db'], env())).toBe(1)
  expect(err.some((l) => l.startsWith('hotspots failed:'))).toBe(true)
})
