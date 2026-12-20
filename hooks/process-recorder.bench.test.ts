import { expect, mock, test } from 'claude-code/testing'

import { HookRecorder, type RecorderHost } from './process-recorder'
import { DEFAULT_CONFIG } from './process/config'
import { EventLine, type ProcessEvent } from './process/event'
import { TranscriptFixture } from './process/fixtures/transcript-fixture'
import { PromptTagger } from './process/prompt-tagger'
import { CallNotes } from './process/signals/call-notes'
import { SignalSettings } from './process/signals/signal-settings'
import { ThinkingProbe } from './process/signals/thinking-probe'
import { TranscriptReader } from './process/transcript-reader'

const MANIFEST = '/work/app/PROJECT_MANIFEST.md'
const TRANSCRIPT = '/home/u/.claude/projects/p/sess1.jsonl'
const LOG = '/home/u/.claude/pipeline/events/app/sess1.jsonl'
const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()

type Seen = { toasts: string[]; denied: boolean }

function world(on: any, files: Record<string, string>, seen: Seen, failWrites = false) {
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'pipeline' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.blit', () => ({ value: {} }))
  on('ui.toast', (_: unknown, e: { text: string }) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('session.info', () => ({ value: { transcriptPath: TRANSCRIPT } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', (_: unknown, e: { path: string; offset?: number; length?: number }) => {
    const text = files[e.path]
    if (text === undefined) throw new Error('missing')
    return { value: e.offset ? text.slice(e.offset) : text }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    if (failWrites && e.path.includes('/events/')) throw new Error('disk full')
    files[e.path] = e.text
    return { value: undefined }
  })
  on('fs.stat', (_: unknown, e: { path: string }) => {
    if (files[e.path] === undefined) throw new Error('missing')
    return { value: { kind: 'file', size: files[e.path]!.length, mtimeMs: 0 } }
  })
  on('fs.list', (_: unknown, e: { path?: string }) => ({
    value: (e.path ?? '').endsWith('/sess1/subagents')
      ? Object.keys(files).filter((p) => p.includes('/sess1/subagents/')).map((p) => ({ name: p.split('/').pop(), kind: 'file', size: 0, mtimeMs: 0, isLink: false }))
      : [],
  }))
  on('session.end', () => ({ sessionId: 'sess1' }))
  on('tool.call', () => (seen.denied ? { deny: 'blocked by a hook' } : { result: {} }))
  on('ui.render', { component: 'StatusLine' }, ($: any, e: any) => $.ui.resolve(e).Text({ children: e.props.text }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a1' }))
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
}

const start = { cwd: '/work/app', surface: 'terminal', isInteractive: true } as const
const done = { reason: 'answer', answer: 'ok', turnId: '1' } as const


const stamp = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)]!

test('hook overhead: tool.call with the recorder stays under 20 ms at p95 over 1000 calls', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: '' }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  const times: number[] = []
  for (let i = 0; i < 1000; i++) {
    const t = stamp()
    await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
    times.push(stamp() - t)
  }
  console.log(`BENCH sequential p95=${p95(times).toFixed(3)}ms max=${Math.max(...times).toFixed(3)}ms`)
  expect(p95(times)).toBeLessThan(20)
  expect(Math.max(...times)).toBeLessThan(100)
})

test('hook overhead: 8 parallel tool calls, 125 rounds, p95 under 20 ms', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: '' }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  const times: number[] = []
  for (let r = 0; r < 125; r++) {
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        const t = stamp()
        await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
        times.push(stamp() - t)
      }),
    )
  }
  console.log(`BENCH parallel p95=${p95(times).toFixed(3)}ms max=${Math.max(...times).toFixed(3)}ms`)
  expect(p95(times)).toBeLessThan(20)
})

test('X-04: signal capture hooks (check, run, call) stay under 10 ms at p95 over 100,000 iterations', async () => {
  const files: Record<string, string> = { '/t/s1.jsonl': '' }
  const host: RecorderHost = {
    now: async () => 1000,
    home: async () => '/home/u',
    transcriptPath: async () => '/t/s1.jsonl',
    fs: {
      read: async (path, options?: { offset?: number }) => {
        if (!(path in files)) throw new Error('missing')
        return files[path]!.slice(options?.offset ?? 0)
      },
      write: async (path, data) => { files[path] = data },
      stat: async (path) => ({ size: files[path]?.length ?? 0 }),
      list: async () => [],
    },
    every: () => {},
    toast: () => {},
  }
  const recorder = new HookRecorder()
  await recorder.start(host, () => '/work/app')
  const times: number[] = []
  for (let i = 0; i < 100_000; i++) {
    const t = stamp()
    recorder.onToolCheck(i, { tool: 'Bash', input: { command: 'ls' }, tool_use_id: `id${i}` }, { decision: 'ask', hook: 'PreToolUse' })
    recorder.onToolRun(i + 1, { tool_use_id: `id${i}` })
    recorder.onToolCall(i + 2, { tool: 'Bash' }, { result: {} })
    times.push(stamp() - t)
  }
  console.log(`BENCH signals hook p95=${p95(times).toFixed(4)}ms max=${Math.max(...times).toFixed(3)}ms`)
  expect(p95(times)).toBeLessThan(10)
})

test('X-04: signal capture in the sync path: mean under 10 ms per event over 2,000 events (engine runtime)', () => {
  const signals = SignalSettings.DEFAULTS
  const notes = new CallNotes(signals, 200)
  const reader = new TranscriptReader({ sessionId: 'b', tagger: new PromptTagger(DEFAULT_CONFIG.tagger), actor: { kind: 'main' }, intentMax: 200, emitStart: false, notes, signals, probe: new ThinkingProbe() })
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 0 }
  let events = 0
  let spent = 0
  const batches = 20
  for (let b = 0; b < batches; b++) {
    const fx = new TranscriptFixture()
    for (let i = 0; i < 100; i++) {
      const id = `t${b}-${i}`
      const n = b * 100 + i
      notes.checked(n, id, { decision: 'ask', hook: 'PreToolUse' })
      notes.ran(n + 1, id)
      fx.assistant({ msgId: `m${id}`, ts: at(n % 50), tools: [{ id, name: i % 2 ? 'Bash' : 'mcp__srv__tool', input: { command: 'bun test' } }], usage })
        .toolResult({ id, ts: at(n % 50), content: ' 12 pass\n 0 fail\n' })
    }
    const text = `${fx}`
    const t = stamp()
    for (const e of reader.feed(text)) {
      EventLine.serialize({ ...e, v: 1, run_id: 'r', task_id: 'T', case: 'c', stage: 'Build', source: 'live', approximate: false } as ProcessEvent)
      events += 1
    }
    spent += stamp() - t
  }
  const mean = spent / events
  console.log(`BENCH signals sync(engine) mean=${mean.toFixed(4)}ms events=${events}`)
  expect(events).toBeGreaterThanOrEqual(2000)
  expect(mean).toBeLessThan(10)
})
