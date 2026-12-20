import { describe, expect, test } from 'bun:test'

import { HookRecorder, type RecorderHost } from './process-recorder'
import { EventLine, type ProcessEvent } from './process/event'
import { TranscriptFixture } from './process/fixtures/transcript-fixture'

const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
const LOG = '/home/u/.claude/pipeline/events/app/s1.jsonl'
const PROBE = '/home/u/.claude/pipeline/signal-probe/s1.json'

interface Opts { config?: object; transcript?: TranscriptFixture; extra?: Record<string, string>; failProbe?: boolean }

const call = (id: string, name = 'Bash') =>
  new TranscriptFixture()
    .prompt(at(0), 'run it')
    .assistant({ msgId: 'm1', ts: at(1), tools: [{ id, name, input: { command: 'ls' } }] })
    .toolResult({ id, ts: at(5), content: 'ok' })

const world = (o: Opts = {}) => {
  const files: Record<string, string> = {
    '/t/s1.jsonl': `${o.transcript ?? call('t1')}`,
    '/home/u/.claude/pipeline/process-config.json': JSON.stringify(o.config ?? {}),
    ...o.extra,
  }
  const host: RecorderHost = {
    now: async () => 1000,
    home: async () => '/home/u',
    transcriptPath: async () => '/t/s1.jsonl',
    fs: {
      read: async (path, options?: { offset?: number }) => {
        if (!(path in files)) throw new Error('missing')
        return files[path]!.slice(options?.offset ?? 0)
      },
      write: async (path, data) => {
        if (o.failProbe && path.includes('signal-probe')) throw new Error('disk full')
        files[path] = data
      },
      stat: async (path) => ({ size: files[path]?.length ?? 0 }),
      list: async () => [],
    },
    every: () => {},
    toast: () => {},
  }
  return { host, files }
}

const events = (files: Record<string, string>): ProcessEvent[] =>
  (files[LOG] ?? '').split('\n').filter(Boolean).map((l) => EventLine.parse(l)!)

const synced = async (o: Opts = {}, before?: (r: HookRecorder) => void) => {
  const w = world(o)
  const r = new HookRecorder()
  await r.start(w.host, () => '/work/app')
  before?.(r)
  await r.sync()
  return { ...w, recorder: r, log: events(w.files) }
}

describe('signals in the recorder', () => {
  test('ask, run, result: the call carries permission', async () => {
    const { log } = await synced({}, (r) => {
      r.onToolCheck(10000, { tool: 'Bash', input: {}, tool_use_id: 't1' }, { decision: 'ask' })
      r.onToolRun(14000, { tool_use_id: 't1' })
    })
    expect(log.find((e) => e.id === 's1:t1')?.permission).toEqual({ by: 'mode', answer: 'allow', delay_ms: 4000 })
  })

  test('a hook verdict gives hook_decision', async () => {
    const { log } = await synced({}, (r) => r.onToolCheck(1, { tool: 'Bash', input: {}, tool_use_id: 't1' }, { decision: 'allow', hook: 'PreToolUse' }))
    expect(log.find((e) => e.id === 's1:t1')?.hook_decision).toEqual({ hook: 'PreToolUse', decision: 'allow' })
  })

  test('git_branch lands on session_start', async () => {
    const { log } = await synced({ extra: { '/work/app/.git/HEAD': 'ref: refs/heads/main\n' } })
    expect(log.find((e) => e.event_type === 'session_start')?.git_branch).toBe('main')
  })

  test('no .git: no branch, no error', async () => {
    const { log } = await synced()
    expect(log.find((e) => e.event_type === 'session_start')?.git_branch).toBeUndefined()
  })

  test('git off in the config leaves out the branch', async () => {
    const { log } = await synced({ config: { signals: { git: false } }, extra: { '/work/app/.git/HEAD': 'ref: refs/heads/main\n' } })
    expect(log.find((e) => e.event_type === 'session_start')?.git_branch).toBeUndefined()
  })

  test('permissions off: no permission', async () => {
    const { log } = await synced({ config: { signals: { permissions: false } } }, (r) => r.onToolCheck(1, { tool: 'Bash', input: {}, tool_use_id: 't1' }, { decision: 'ask' }))
    expect(log.find((e) => e.id === 's1:t1')?.permission).toBeUndefined()
  })

  test('no tool_use_id: nothing noted, no error', async () => {
    const { log } = await synced({}, (r) => {
      r.onToolCheck(1, { tool: 'Bash', input: {} }, { decision: 'ask' })
      r.onToolRun(2, {})
    })
    expect(log.find((e) => e.id === 's1:t1')?.permission).toBeUndefined()
  })

  test('a denial still records friction as before', async () => {
    const { log } = await synced({}, (r) => r.onToolCheck(7, { tool: 'Bash', input: { command: 'rm -rf x' }, tool_use_id: 't9' }, { decision: 'deny', reason: 'no' }))
    const f = log.find((e) => e.event_type === 'friction')
    expect(f).toMatchObject({ friction_kind: 'permission_denial', raw_tool: 'Bash', command_head: 'rm', intent: 'no' })
  })

  test('the probe file says works when thinking text is there', async () => {
    const t = new TranscriptFixture().prompt(at(0), 'hi')
      .raw({ type: 'assistant', uuid: 'x', timestamp: at(1), message: { id: 'm1', role: 'assistant', content: [{ type: 'thinking', thinking: 'ponder' }] } })
      .assistant({ msgId: 'm1', ts: at(1), text: 'done', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })
    const { files } = await synced({ transcript: t })
    expect(JSON.parse(files[PROBE]!).thinking).toMatchObject({ outcome: 'works', seen: 1, available: 1, captured: 0, updated: 1000 })
  })

  test('the probe file says empty when the text is missing', async () => {
    const t = new TranscriptFixture().prompt(at(0), 'hi')
      .raw({ type: 'assistant', uuid: 'x', timestamp: at(1), message: { id: 'm1', role: 'assistant', content: [{ type: 'thinking' }] } })
      .assistant({ msgId: 'm1', ts: at(1), text: 'done' })
    const { files } = await synced({ transcript: t })
    expect(JSON.parse(files[PROBE]!).thinking.outcome).toBe('empty')
  })

  test('no thinking blocks: no probe file', async () => {
    const { files } = await synced()
    expect(PROBE in files).toBe(false)
  })

  test('a failing probe write does not make sync throw', async () => {
    const t = new TranscriptFixture().prompt(at(0), 'hi')
      .raw({ type: 'assistant', uuid: 'x', timestamp: at(1), message: { id: 'm1', role: 'assistant', content: [{ type: 'thinking', thinking: 'p' }] } })
      .assistant({ msgId: 'm1', ts: at(1), text: 'done' })
    const w = world({ transcript: t, failProbe: true })
    const r = new HookRecorder()
    await r.start(w.host, () => '/work/app')
    await expect(r.sync()).resolves.toBeUndefined()
    expect(events(w.files).length).toBeGreaterThan(0)
  })
})
