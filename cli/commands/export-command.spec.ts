import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { EventStore } from '../../hooks/process/event-store'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { OldTabScan } from '../evidence/old-tab-scan'
import type { CliEnv } from './cli-env'
import { ExportCommand } from './export-command'

async function harness(events: ProcessEvent[] = []) {
  const out: string[] = []
  const err: string[] = []
  const files = new MemoryFileStore()
  const env: CliEnv = {
    pipelineDir: '/pipe',
    eventsRoot: '/pipe/events',
    files,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    now: () => Date.UTC(2026, 11, 20, 12, 0, 0),
  }
  if (events.length > 0) {
    await new EventStore({ files, root: env.eventsRoot, config: DEFAULT_CONFIG, warn: () => {} }).append('demo', 's1', events)
  }
  return { env, out, err, files }
}

const sampleEvent: ProcessEvent = {
  v: 1,
  id: 's1:1',
  ts: Date.UTC(2026, 11, 18, 9, 0, 0),
  run_id: 'demo:r1',
  session_id: 's1',
  task_id: 't1',
  case: 'demo',
  stage: 'Build',
  event_type: 'tool_call',
  raw_tool: 'Edit',
  command_head: '',
  command_sub: '',
  file_paths: ['src/app.ts'],
  actor: { kind: 'main', model: 'claude-sonnet-5-5' },
  intent: 'edit app sk-ant-api03-1234567890abcdefghijklmnop1234567890',
  outcome: { status: 'ok' },
  tokens: { input: 20, output: 100, cache_read: 0, cache_write: 0 },
  duration_ms: 1500,
  commit_sha: '',
  source: 'live',
  approximate: false,
}

describe('ExportCommand md and html formats', () => {
  test('exports Markdown with --format md', async () => {
    const { env, files, out } = await harness([sampleEvent])
    expect(await ExportCommand.run(['demo', '--format', 'md', '--out', '/x/out.md'], env)).toBe(0)
    const md = await files.read('/x/out.md')
    expect(md).toStartWith('# Process report: demo')
    expect(md).toContain('## Six axes')
    expect(md).not.toContain('sk-ant-api03-1234567890abcdefghijklmnop1234567890')
    expect(out[0]).toBe('wrote /x/out.md')
  })

  test('exports self-contained static HTML with --format html', async () => {
    const { env, files, out } = await harness([sampleEvent])
    expect(await ExportCommand.run(['demo', '--format', 'html'], env)).toBe(0)
    const html = await files.read('/pipe/viewer/demo.html')
    expect(html).toContain('<title>Tracemill Report and Eval</title>')
    expect(html).toMatch(/default-src 'none'/)
    expect(OldTabScan.find(html ?? '')).toEqual([])
    expect(out[0]).toBe('wrote /pipe/viewer/demo.html')
  })

  test('exports valid First run HTML on empty case for --format html, still returns 1 for csv', async () => {
    const { env, files } = await harness([])
    expect(await ExportCommand.run(['empty', '--format', 'html'], env)).toBe(0)
    const html = await files.read('/pipe/viewer/empty.html')
    expect(html).toContain('<title>Tracemill Report and Eval</title>')
    expect(await ExportCommand.run(['empty', '--format', 'csv'], env)).toBe(1)
  })
})
