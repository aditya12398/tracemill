import { afterAll, beforeAll, expect, test } from 'bun:test'
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { NodeFileStore } from './node-file-store'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'
import type { ProcessEvent } from '../hooks/process/event'

let root = ''
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'rotation-'))
})
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const ev = (i: number): ProcessEvent =>
  ({
    v: 1, id: `s:${i}`, ts: 1_700_000_000_000 + i, run_id: 'r', session_id: 's', task_id: 'T-1', case: 'c', stage: 'Specs',
    event_type: 'tool_call', raw_tool: 'Bash', command_head: 'ls', command_sub: '', file_paths: [], actor: { kind: 'main' },
    intent: 'x'.repeat(150), outcome: { status: 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
    duration_ms: 1, commit_sha: '', source: 'live', approximate: false,
  }) as ProcessEvent

const gz = (dir: string): string[] => readdirSync(dir).filter((n) => n.endsWith('.jsonl.gz')).sort()

test('rotation at a 1 MB cap: 7 rotations keep 5 gzip segments and the reader returns events in order', async () => {
  const warnings: string[] = []
  const config = { ...DEFAULT_CONFIG, rotation: { maxBytes: 1_000_000, keep: 5 } }
  const store = new EventStore({ files: new NodeFileStore(), root, config, warn: (m) => warnings.push(m) })
  let i = 0
  while (i < 40_000) await store.append('c', 's', Array.from({ length: 500 }, () => ev(i++)))
  const dir = join(root, 'c')
  expect(warnings).toEqual([])
  expect(gz(dir).length).toBe(5)
  const all = await store.readCase('c')
  const ts = all.map((e) => e.ts)
  expect([...ts].sort((a, b) => a - b)).toEqual(ts)
  expect(new Set(all.map((e) => e.id)).size).toBe(all.length)
}, 120_000)

test('the real 50 MB cap: a 49 MB file does not rotate, a 51 MB file does', async () => {
  const forCase = (name: string, bytes: number) => {
    const dir = join(root, name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 's.jsonl'), '')
    const line = JSON.stringify(ev(0)) + '\n'
    const chunk = line.repeat(10_000)
    for (let written = 0; written < bytes; written += chunk.length) appendFileSync(join(dir, 's.jsonl'), chunk)
    return dir
  }
  const mk = () => new EventStore({ files: new NodeFileStore(), root, config: DEFAULT_CONFIG, warn: () => {} })
  const small = forCase('c49', 49_000_000)
  await mk().append('c49', 's', [ev(1)])
  expect(gz(small).length).toBe(0)
  const big = forCase('c51', 51_000_000)
  await mk().append('c51', 's', [ev(1)])
  expect(gz(big).length).toBe(1)
}, 120_000)
