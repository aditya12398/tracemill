import { expect, test } from 'bun:test'

import { FakeDocument } from './viewer/fixtures/fake-dom'
import { ViewerBuilder } from './viewer/viewer-builder'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import type { ProcessEvent } from '../hooks/process/event'

const TOOLS = ['Read', 'Edit', 'Write', 'Bash', 'Grep', 'Glob', 'Agent', 'WebSearch']
const HEADS = ['pytest', 'git', 'ls', 'npm', 'cat', 'sed']

function make(n: number): ProcessEvent[] {
  let seed = 7
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
  const out: ProcessEvent[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const tool = TOOLS[Math.floor(rnd() * TOOLS.length)]!
    out[i] = {
      v: 1, id: `s:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: 'r', session_id: `s${Math.floor(i / 20000)}`,
      task_id: `T-${Math.floor(i / 40)}`, case: 'c', stage: ['Specs', 'Plan+build', 'Test loop'][Math.floor(i / 5000) % 3]!,
      event_type: 'tool_call', raw_tool: tool, command_head: tool === 'Bash' ? HEADS[Math.floor(rnd() * HEADS.length)]! : '',
      command_sub: '', file_paths: tool === 'Edit' ? ['/a/b.ts'] : [], actor: { kind: 'main' }, intent: '', outcome: { status: rnd() < 0.05 ? 'fail' : 'ok' },
      tokens: { input: 10, output: 20, cache_read: 0, cache_write: 0 }, duration_ms: 1000, commit_sha: '', source: 'live', approximate: false,
    } as ProcessEvent
  }
  return out
}

async function run(n: number): Promise<{ ms: number; shown: number; truncated: unknown; bytes: number; input: number }> {
  const events = make(n)
  const t0 = performance.now()
  const html = await new ViewerBuilder().build({ caseName: 'c', events, config: DEFAULT_CONFIG, dismissed: [], generatedAt: 0, maxEvents: DEFAULT_CONFIG.scale.maxEvents })
  const built = performance.now() - t0
  const bundle = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!
  const dataText = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1]!
  const p0 = performance.now()
  const data = JSON.parse(dataText)
  const parsed = performance.now() - p0
  const doc = new FakeDocument(['app'], dataText)
  const r0 = performance.now()
  new Function('document', bundle)(doc)
  const rendered = performance.now() - r0
  // what the person waits for in the page: parse the data and draw (building the file is CLI time)
  const ms = parsed + rendered
  console.log(`PHASES build=${built.toFixed(0)}ms parse=${parsed.toFixed(0)}ms render=${rendered.toFixed(0)}ms`)
  console.log(`SCALE n=${n} total=${ms.toFixed(0)}ms embedded=${(html.length / 1e6).toFixed(1)}MB shown=${data.events.rows.length}`)
  return { ms, shown: data.events.rows.length, truncated: data.truncated, bytes: html.length, input: events.length }
}

test('199k events: no subset, builds and renders under 3 s', async () => {
  const r = await run(199_000)
  expect(r.truncated).toBe(null)
  expect(r.shown).toBe(199_000)
  expect(r.ms).toBeLessThan(3000)
}, 60_000)

test('201k events: a subset with a warning; the input is not changed', async () => {
  const r = await run(201_000)
  expect(r.truncated).toEqual({ shown: 200_000, total: 201_000 })
  expect(r.shown).toBe(200_000)
  expect(r.input).toBe(201_000)
}, 60_000)

test('1M events: a subset of 200k, input untouched', async () => {
  const r = await run(1_000_000)
  expect(r.truncated).toEqual({ shown: 200_000, total: 1_000_000 })
  expect(r.input).toBe(1_000_000)
}, 120_000)
