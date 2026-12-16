import { expect, mock, test } from 'claude-code/testing'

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
