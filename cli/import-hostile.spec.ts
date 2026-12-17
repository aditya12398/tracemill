import { describe, expect, test } from 'bun:test'

import { ImportCommand } from './commands/import-command'
import type { CliEnv } from './commands/cli-env'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'
import type { ProcessEvent } from '../hooks/process/event'

const KEY = 'sk-FAKEFAKE12345678'
const line = (over: Record<string, unknown> = {}) => JSON.stringify({ harness: 'other', session: 's1', ts: 1000, type: 'tool_call', tool: 'bash', ...over })

async function run(...lines: string[]) {
  const out: string[] = []
  const files = new MemoryFileStore()
  const env: CliEnv = { pipelineDir: '/pipe', eventsRoot: '/pipe/events', files, out: (s) => out.push(s), err: (s) => out.push(s), now: () => 0 }
  const store = new EventStore({ files, root: env.eventsRoot, config: DEFAULT_CONFIG, warn: () => {} })
  await files.write('/in.jsonl', lines.join('\n'))
  const go = () => ImportCommand.run(['/in.jsonl', '--case', 'demo'], env)
  return { out, files, store, go, stored: async () => JSON.stringify(await store.readCase('demo')) }
}

describe('hostile import', () => {
  test('markup and spreadsheet formulas are kept as text, never as a name', async () => {
    const r = await run(line({ harness: '=cmd' }), line({ session: '<script>' }), line({ type: 'prompt', text: '<script>alert(1)</script>', model: '=cmd|a' }))
    expect(await r.go()).toBe(0)
    expect(r.out.join()).toContain('2 lines skipped')
    const events = await r.store.readCase('demo')
    expect(events.length).toBe(1)
    expect(events[0]!.actor.model).not.toBe('=cmd|a')
  })

  test('a key in a name field is never stored', async () => {
    const r = await run(line({ session: KEY }), line({ harness: KEY.toLowerCase().replace('sk-', 'sk-a') }), line({ session: 's2', model: KEY, tool: KEY, agent: KEY, type: 'agent_spawn' }))
    await r.go()
    const all = await r.stored()
    expect(all).not.toContain('FAKEFAKE')
    expect(all).not.toContain('fakefake')
    expect(all).toContain('other-s2')
  })

  test('a time no calendar holds is skipped, not a crash', async () => {
    const r = await run(line({ ts: 1e300 }), line({ ts: -5 }), line({ ts: 2000 }))
    expect(await r.go()).toBe(0)
    expect(r.out.join()).toContain('imported 1 events')
    expect(r.out.join()).toContain('2 lines skipped')
  })

  test('huge words and counts are bounded', async () => {
    const r = await run(line({ command: 'a'.repeat(500000), tokens: { output: 1e308 } }))
    expect(await r.go()).toBe(0)
    const [e] = await r.store.readCase('demo')
    expect(e!.command_head.length).toBeLessThanOrEqual(60)
    expect(e!.tokens.output).toBe(0)
  })

  test('a name that rebuilds a Claude Code session id leaves that session alone', async () => {
    const r = await run(line({ harness: 'ab12', session: 'cd-ef' }))
    await r.store.append('demo', 'ab12-cd-ef', [{ v: 1, id: 'ab12-cd-ef:1', ts: 1, run_id: 'r', session_id: 'ab12-cd-ef', task_id: 'T-1', case: 'demo', stage: '', event_type: 'user_prompt', raw_tool: '', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: 'mine', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false } as ProcessEvent])
    expect(await r.go()).toBe(1)
    expect((await r.store.readCase('demo')).length).toBe(1)
    expect(r.out.join()).toContain('ab12-cd-ef')
  })
})
