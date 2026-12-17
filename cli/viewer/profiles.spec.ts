import { describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import { EventStore } from '../../hooks/process/event-store'
import { GroupComparison } from '../../hooks/process/analysis/group-comparison'
import { GroupFormat } from '../../hooks/process/analysis/group-format'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import type { CliEnv } from '../commands/cli-env'
import { CompareCommand } from '../commands/compare-command'
import type { ProcessEvent } from '../../hooks/process/event'
import { ReportDigest } from './client/report-digest'
import { ViewerBuilder } from './viewer-builder'

const ev = (n: number, over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1, id: `s:${n}`, ts: n * 1000, run_id: 'r', session_id: 's', task_id: `T-${n}`, case: 'c', stage: 'Build', event_type: 'tool_call', raw_tool: 'Read',
  command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main', model: 'm-1' }, intent: '', outcome: { status: 'ok' },
  tokens: { input: 0, output: 1, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false, ...over,
})
const events = Array.from({ length: 6 }, (_, i) => ev(i + 1))

describe('task figures in the page and the report', () => {
  test('the command, the screen and the report give the same numbers when the page has to drop events', async () => {
    const many = Array.from({ length: 24 }, (_, i) => ev(i + 1, { actor: { kind: 'main', model: i % 2 ? 'm-1' : 'm-2' }, outcome: { status: i % 5 ? 'ok' : 'fail' } }))
    const out: string[] = []
    const files = new MemoryFileStore()
    const env: CliEnv = { pipelineDir: '/pipe', eventsRoot: '/pipe/events', files, out: (s) => out.push(s), err: (s) => out.push(s), now: () => 0 }
    const store = new EventStore({ files, root: env.eventsRoot, config: DEFAULT_CONFIG, warn: () => {} })
    await store.append('c', 's', many)
    expect(await CompareCommand.run(['c', '--by', 'model', '--format', 'md'], env)).toBe(0)

    const html = await new ViewerBuilder().build({ caseName: 'c', events: many, config: DEFAULT_CONFIG, dismissed: [], generatedAt: 0, maxEvents: 4 })
    const page = JSON.parse(html.split('<script id="data" type="application/json">')[1]!.split('</script>')[0]!)
    // what the Compare screen draws is this comparison of the page's profiles
    const screen = GroupFormat.of(GroupComparison.of(page.profiles, { by: 'model' }, DEFAULT_CONFIG.thresholds.tooFew), 'model', 'md')

    expect(out.join('\n').trim()).toBe(screen.trim())
    expect(ReportDigest.markdown({ events: many, config: DEFAULT_CONFIG })).toContain(screen.trim())
  })

  test('the page holds profiles of every task, also those of events it has no room for', async () => {
    const html = await new ViewerBuilder().build({ caseName: 'c', events, config: DEFAULT_CONFIG, dismissed: [], generatedAt: 0, maxEvents: 2 })
    const data = JSON.parse(html.split('<script id="data" type="application/json">')[1]!.split('</script>')[0]!)
    expect(data.truncated.shown).toBe(2)
    expect(data.profiles.map((p: { task_id: string }) => p.task_id)).toEqual(events.map((e) => e.task_id))
  })

  test('the report compares models, and harnesses once there are two', () => {
    const one = ReportDigest.markdown({ events, config: DEFAULT_CONFIG })
    expect(one).toContain('## Setups compared')
    expect(one).toContain('| claude-code | m-1 | all | 6 |')
    expect(one.split('| harness | model |').length).toBe(2)
    const two = ReportDigest.markdown({ events: [...events, ev(7, { harness: 'other', session_id: 'o' })], config: DEFAULT_CONFIG })
    expect(two.split('| harness | model |').length).toBe(3)
    expect(two).toContain('| other | m-1 | all | 1 | 0 | too few |')
  })
})
