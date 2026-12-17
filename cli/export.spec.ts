import { describe, expect, test } from 'bun:test'

import { ExportCommand } from './commands/export-command'
import type { CliEnv } from './commands/cli-env'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'
import type { ProcessEvent } from '../hooks/process/event'

async function harness() {
  const out: string[] = []
  const files = new MemoryFileStore()
  const env: CliEnv = { pipelineDir: '/pipe', eventsRoot: '/pipe/events', files, out: (s) => out.push(s), err: (s) => out.push(s), now: () => 0 }
  await new EventStore({ files, root: env.eventsRoot, config: DEFAULT_CONFIG, warn: () => {} }).append('demo', 's1', [{ v: 1, id: 's1:1', ts: 1, run_id: 'r', session_id: 's1', task_id: 'T1', case: 'demo', stage: 'Build', event_type: 'user_prompt', raw_tool: '', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: 'private words', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false } as ProcessEvent])
  return { env, out, files }
}

describe('export', () => {
  test('writes CSV beside the pages, without the words unless asked', async () => {
    const { env, files } = await harness()
    expect(await ExportCommand.run(['demo', '--format', 'csv'], env)).toBe(0)
    expect(await files.read('/pipe/viewer/demo.csv')).not.toContain('private words')
    expect(await ExportCommand.run(['demo', '--format', 'csv', '--with-text'], env)).toBe(0)
    expect(await files.read('/pipe/viewer/demo.csv')).toContain('private words')
  })

  test('writes XES where it is told, with the switch in any place', async () => {
    const { env, files } = await harness()
    expect(await ExportCommand.run(['--with-text', 'demo', '--format', 'xes', '--out', '/x/log.xes'], env)).toBe(0)
    expect(await files.read('/x/log.xes')).toContain('private words')
    expect(await files.read('/x/log.xes')).toContain('<extension name="Concept" prefix="concept"')
  })

  test('refuses an unknown format, and a case with nothing in it', async () => {
    const { env, files } = await harness()
    expect(await ExportCommand.run(['demo', '--format', 'pdf'], env)).toBe(2)
    expect(await ExportCommand.run(['none', '--format', 'csv'], env)).toBe(1)
    expect(await files.read('/pipe/viewer/none.csv')).toBeNull()
  })
})
