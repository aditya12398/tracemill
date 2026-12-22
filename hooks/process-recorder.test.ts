import { expect, mock, test } from 'claude-code/testing'

import { HookRecorder, type RecorderHost } from './process-recorder'
import { TranscriptFixture } from './process/fixtures/transcript-fixture'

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
    // like the real host: bytes, and never more than was asked for
    const from = e.offset ?? 0
    const bytes = new TextEncoder().encode(text).slice(from, e.length === undefined ? undefined : from + e.length)
    return { value: new TextDecoder().decode(bytes) }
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

function lines(files: Record<string, string>): any[] {
  return (files[LOG] ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

test('turn end syncs the transcript into the session log with case, stage and ids', async ($, on) => {
  const files: Record<string, string> = {
    [MANIFEST]: 'Stage: Plan and build',
    [TRANSCRIPT]: new TranscriptFixture()
      .prompt(at(0), 'build it')
      .assistant({ msgId: 'm1', ts: at(1), text: 'running tests', tools: [{ id: 't1', name: 'Bash', input: { command: 'pytest -q' } }] })
      .toolResult({ id: 't1', ts: at(3), content: '3 failed, 5 passed' })
      .toString(),
  }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  await $.turn.complete(done)
  const got = lines(files)
  const tool = got.find((l) => l.event_type === 'tool_call')
  expect(tool).toMatchObject({ case: 'app', raw_tool: 'Bash', command_head: 'pytest', session_id: 'sess1', source: 'live' })
  expect(tool.stage).toBe('Plan+build')
  expect(got.some((l) => l.event_type === 'user_prompt')).toBe(true)
})

test('a second turn adds only what is new', async ($, on) => {
  const first = new TranscriptFixture().prompt(at(0), 'one')
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: first.toString() }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  await $.turn.complete(done)
  const n = lines(files).length
  await $.turn.complete(done)
  expect(lines(files).length).toBe(n)
  files[TRANSCRIPT] = first.prompt(at(9), 'two').toString()
  await $.turn.complete(done)
  expect(lines(files).filter((l) => l.event_type === 'user_prompt').length).toBe(2)
})

test('a hook block and an agent spawn are logged, and the tool answer is unchanged', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: '' }
  files['/home/u/.claude/pipeline/process-config.json'] = '{"stages":{"detect":"infer"},"judge":{"kind":"off"}}' // already asked: the first-use questions are not under test
  world(on, files, { toasts: [], denied: true })
  await $.session.start(start)
  const out = await $.tool.call({ tool: 'Bash', command: 'rm -rf x' } as any)
  expect(out).toMatchObject({ deny: 'blocked by a hook' })
  await $.agent.spawn({
    tool_use_id: 'tu1', prompt: 'p', description: 'task 1', subagentType: 'implementer', background: false, fork: false,
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm',
  })
  await $.turn.complete(done)
  const got = lines(files)
  expect(got.find((l) => l.event_type === 'friction')).toMatchObject({ friction_kind: 'hook_block', raw_tool: 'Bash' })
  expect(got.find((l) => l.event_type === 'agent_spawn')).toMatchObject({ agent_id: 'a1', id: 'sess1:tu1' })
})

test('a failing log write warns once and never changes a hook answer', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Specs', [TRANSCRIPT]: new TranscriptFixture().prompt(at(0), 'x').toString() }
  files['/home/u/.claude/pipeline/welcomed.json'] = '{}' // not a first session: the only message is the warning
  const seen: Seen = { toasts: [], denied: false }
  world(on, files, seen, true)
  await $.session.start(start)
  await $.turn.complete(done)
  const out = await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
  await $.turn.complete(done)
  expect(out).toEqual({ result: {} })
  expect(seen.toasts.length).toBe(1)
})

test('a subagent run is read from its folder and closed with a return event at session end', async ($, on) => {
  const dir = '/home/u/.claude/projects/p/sess1/subagents'
  const files: Record<string, string> = {
    [MANIFEST]: 'Stage: Plan and build',
    [TRANSCRIPT]: '',
    [`${dir}/agent-a1.meta.json`]: JSON.stringify({ agentType: 'implementer', description: 'task 1', model: 'haiku' }),
    [`${dir}/agent-a1.jsonl`]: new TranscriptFixture()
      .assistant({ msgId: 'x1', ts: at(2), tools: [{ id: 'q1', name: 'Bash', input: { command: 'ls' } }], usage: { input_tokens: 1, output_tokens: 40, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })
      .toolResult({ id: 'q1', ts: at(3), content: 'ok' })
      .toString(),
  }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  await $.session.end({ reason: 'other' } as any)
  const got = lines(files)
  const inner = got.find((l) => l.event_type === 'tool_call')
  expect(inner.actor).toMatchObject({ kind: 'agent', agent_id: 'a1', agent_type: 'implementer' })
  const ret = got.find((l) => l.event_type === 'agent_return')
  expect(ret).toMatchObject({ agent_id: 'a1', agent_task: 'task 1' })
  expect(ret.tokens.output).toBe(0)
  expect(inner.tokens.output).toBe(40)
})

test('isRunning is false before start and true after a successful start', async () => {
  const files: Record<string, string> = { [TRANSCRIPT]: '' }
  const host: RecorderHost = {
    now: async () => 1000,
    home: async () => '/home/u',
    transcriptPath: async () => TRANSCRIPT,
    fs: {
      read: async (path) => {
        if (!(path in files)) throw new Error('missing')
        return files[path]!
      },
      write: async (path, data) => { files[path] = data },
      stat: async (path) => ({ size: files[path]?.length ?? 0 }),
      list: async () => [],
    },
    every: () => {},
    toast: () => {},
  }
  const recorder = new HookRecorder()
  expect(recorder.isRunning()).toBe(false)
  await recorder.start(host, () => '/work/app')
  expect(recorder.isRunning()).toBe(true)
})

test('a line longer than one read of the file does not end the recording', async ($, on) => {
  const files: Record<string, string> = {
    [MANIFEST]: 'Stage: Plan and build',
    [TRANSCRIPT]: new TranscriptFixture()
      .prompt(at(0), 'build it')
      .assistant({ msgId: 'm1', ts: at(1), text: 'reading', tools: [{ id: 't1', name: 'Bash', input: { command: 'pytest -q' } }] })
      // three-byte characters, so reads end inside one
      .toolResult({ id: 't1', ts: at(3), content: '€'.repeat(900_000) })
      .assistant({ msgId: 'm2', ts: at(4), text: 'again', tools: [{ id: 't2', name: 'Bash', input: { command: 'ls -la' } }] })
      .toolResult({ id: 't2', ts: at(5), content: 'ok' })
      .toString(),
  }
  world(on, files, { toasts: [], denied: false })
  await $.session.start(start)
  await $.turn.complete(done)
  expect(lines(files).filter((l) => l.event_type === 'tool_call').map((l) => l.command_head)).toEqual(['pytest', 'ls'])
})
