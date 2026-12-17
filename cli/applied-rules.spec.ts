import { describe, expect, test } from 'bun:test'

import { AppliedFile } from './applied-file'
import { ProposalsCommand } from './commands/proposals-command'
import type { CliEnv } from './commands/cli-env'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'
import type { ProcessEvent } from '../hooks/process/event'
import { CaseData } from './commands/case-data'
import { CaseAnalysis } from './commands/case-analysis'

const IDLE = DEFAULT_CONFIG.thresholds.idleMs
const PATH = '/pipe/proposals-applied.json'
const rule = { id: 'abc', text: 'Stop.', target: '~/.claude/CLAUDE.md', kinds: ['loop' as const], ts: 5 }

function env(files = new MemoryFileStore()) {
  const out: string[] = []
  const err: string[] = []
  const e: CliEnv = { pipelineDir: '/pipe', eventsRoot: '/pipe/events', files, out: (s) => out.push(s), err: (s) => err.push(s), now: () => 0 }
  return { e, out, err, files }
}

/** three long waits, which is enough for one proposal */
async function seed(e: CliEnv): Promise<string> {
  const store = new EventStore({ files: e.files, root: e.eventsRoot, config: DEFAULT_CONFIG, warn: e.err })
  for (let i = 0; i < 4; i++) {
    await store.append('demo', 's1', [{ v: 1, id: `s1:${i}`, ts: i * IDLE * 3, run_id: 'r', session_id: 's1', task_id: 'T1', case: 'demo', stage: 'Build', event_type: 'user_prompt', raw_tool: '', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: 'go', outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false } as ProcessEvent])
  }
  const { config } = await CaseData.config(e)
  return CaseAnalysis.proposals(await CaseData.events(e, 'demo', config), config, [])[0].id
}

describe('the record of applied rules', () => {
  test('keeps what it had and adds the new one; applying again moves its date', async () => {
    const { e } = env()
    await AppliedFile.record(e, rule)
    await AppliedFile.record(e, { ...rule, id: 'def' })
    await AppliedFile.record(e, { ...rule, ts: 9 })
    expect((await AppliedFile.read(e)).map((r) => [r.id, r.ts])).toEqual([['def', 5], ['abc', 9]])
  })

  test('a damaged file is reported and left as it was', async () => {
    const { e, err, files } = env()
    await files.write(PATH, '{broken')
    expect(await AppliedFile.record(e, rule)).toBe(false)
    expect(await files.read(PATH)).toBe('{broken')
    expect(err.join(' ')).toContain('proposals-applied.json')
  })

  test('a rule applied by hand is recorded with the date given', async () => {
    const { e, out } = env()
    const id = await seed(e)
    expect(await ProposalsCommand.run(['applied', id, '--on', '2026-12-02', '--case', 'demo'], e)).toBe(0)
    const [r] = await AppliedFile.read(e)
    expect([r.id, r.ts, r.kinds.length > 0]).toEqual([id, Date.parse('2026-12-02'), true])
    expect(out.join(' ')).toContain('recorded')
  })

  test('a date that is no date, or a proposal that does not exist, records nothing', async () => {
    const { e } = env()
    const id = await seed(e)
    expect(await ProposalsCommand.run(['applied', id, '--on', 'soon', '--case', 'demo'], e)).toBe(2)
    expect(await ProposalsCommand.run(['applied', 'nope', '--on', '2026-12-02', '--case', 'demo'], e)).toBe(1)
    expect(await AppliedFile.read(e)).toEqual([])
  })
})
