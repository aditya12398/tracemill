import { expect, test } from 'bun:test'
import { homedir } from 'node:os'

import { ApplyCommand } from './commands/apply-command'
import { CaseAnalysis } from './commands/case-analysis'
import { CaseData } from './commands/case-data'
import type { CliEnv } from './commands/cli-env'
import { CompareCommand } from './commands/compare-command'
import { FlagsCommand } from './commands/flags-command'
import { ProposalsCommand } from './commands/proposals-command'
import { ViewCommand } from './commands/view-command'
import { EventCodec } from './viewer/client/event-codec'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import { EventStore } from '../hooks/process/event-store'
import type { ProcessEvent } from '../hooks/process/event'

const PIPE = '/pipe'
const ROOT = '/pipe/events'
const CLAUDE_MD_REL = '.claude/CLAUDE.md'
const COST_TEXT = 'Check scope and cost after 50k tokens without a commit, test gain or stage move.'
const IDLE = DEFAULT_CONFIG.thresholds.idleMs

// Targets resolve against homedir(); the store is in memory, so nothing real is written.
const home = homedir()

function ev(i: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1,
    id: `s1:${i}`,
    ts: 1000 + i,
    run_id: 'r1',
    session_id: 's1',
    task_id: 't1',
    case: 'demo',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Bash',
    command_head: 'ls',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: `step ${i}`,
    outcome: { status: 'ok' },
    tokens: { input: 1, output: 2, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...over,
  }
}

function harness(files: MemoryFileStore, over: Partial<CliEnv> = {}): { env: CliEnv; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  const env: CliEnv = {
    pipelineDir: PIPE,
    eventsRoot: ROOT,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files,
    now: () => 5000,
    ...over,
  }
  return { env, out, err }
}

async function seed(files: MemoryFileStore, caseName: string, events: ProcessEvent[]): Promise<void> {
  await new EventStore({ files, root: ROOT, config: DEFAULT_CONFIG, warn: () => {} }).append(caseName, 's1', events)
}

function dataOf(html: string): { config: typeof DEFAULT_CONFIG; events: ProcessEvent[]; other?: { caseName: string; events: ProcessEvent[] } } {
  const m = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)
  if (!m) throw new Error('no data tag')
  const data = JSON.parse(m[1])
  return { ...data, events: EventCodec.decode(data.events), other: data.other && { caseName: data.other.caseName, events: EventCodec.decode(data.other.events) } }
}

function lineWith(out: string[], text: string): string {
  const line = out.find((l) => l.includes(text))
  if (line === undefined) throw new Error(`no line with ${text}`)
  return line
}

function waitEvents(): ProcessEvent[] {
  return [0, 1, 2, 3].map((i) => ev(i, { ts: 1000 + i * (2 * IDLE + 1) }))
}

test('view writes a viewer file with the data tag and the events', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', [ev(1, { intent: 'alpha step' }), ev(2, { intent: 'beta step' })])
  const { env, out } = harness(files)
  expect(await ViewCommand.run(['demo'], env)).toBe(0)
  const html = await files.read(`${PIPE}/viewer/demo.html`)
  expect(html).toContain('<script id="data"')
  expect(html).toContain('alpha step')
  expect(html).toContain('beta step')
  expect(out.join('\n')).toContain('2 events')
})

test('view with a config mapping override embeds the overridden groups and the same events', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', [ev(1, { intent: 'alpha step' })])
  await files.write(`${PIPE}/process-config.json`, JSON.stringify({ mapping: [{ tool: 'Bash', group: 'Custom group', step: 'custom' }] }))
  const { env } = harness(files)
  expect(await ViewCommand.run(['demo'], env)).toBe(0)
  const data = dataOf((await files.read(`${PIPE}/viewer/demo.html`)) ?? '')
  expect(data.config.mapping[0].group).toBe('Custom group')
  expect(data.events.map((e) => e.intent)).toEqual(['alpha step'])
})

test('view with invalid config JSON prints a warning and uses defaults', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', [ev(1)])
  await files.write(`${PIPE}/process-config.json`, '{ not json')
  const { env, err } = harness(files)
  expect(await ViewCommand.run(['demo'], env)).toBe(0)
  expect(err.join('\n')).toContain('config invalid: using defaults')
  const data = dataOf((await files.read(`${PIPE}/viewer/demo.html`)) ?? '')
  expect(data.config).toEqual(DEFAULT_CONFIG)
})

test('view with 200,001 events prints the subset warning', async () => {
  const files = new MemoryFileStore()
  const many = Array.from({ length: 200001 }, (_, i) => ev(i, { id: `s1:${i}`, ts: 1000 + i, intent: '' }))
  await seed(files, 'big', many)
  const { env, out } = harness(files)
  expect(await ViewCommand.run(['big'], env)).toBe(0)
  expect(out.join('\n')).toContain('subset')
}, 60000)

test('view writes the report as Markdown beside the page', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', [ev(1), ev(2)])
  const { env } = harness(files)
  expect(await ViewCommand.run(['demo'], env)).toBe(0)
  expect(await files.read(`${PIPE}/viewer/demo.md`)).toStartWith('# Process report: demo')
  expect(await ViewCommand.run(['demo', '--out', '/x/page'], env)).toBe(0)
  expect(await files.read('/x/page.md')).toStartWith('# Process report: demo')
})

test('view with an unknown case still writes the empty viewer', async () => {
  const files = new MemoryFileStore()
  const { env, out } = harness(files)
  expect(await ViewCommand.run(['ghost'], env)).toBe(0)
  expect(out.join('\n')).toContain('no events found for ghost')
  expect(await files.read(`${PIPE}/viewer/ghost.html`)).toContain('<script id="data"')
})

test('view --compare embeds the second case under data.other', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', [ev(1)])
  await seed(files, 'other', [ev(2, { case: 'other', intent: 'second case step' })])
  const { env } = harness(files)
  expect(await ViewCommand.run(['demo', '--compare', 'other'], env)).toBe(0)
  const data = dataOf((await files.read(`${PIPE}/viewer/demo.html`)) ?? '')
  expect(data.other?.caseName).toBe('other')
  expect(data.other?.events.map((e) => e.intent)).toEqual(['second case step'])
})

/** two tasks that cost much and got nowhere, which is enough for one proposal */
function costEvents(): ProcessEvent[] {
  return [1, 2].map((i) => ev(i, { task_id: `t${i}`, tokens: { input: 0, output: 60000, cache_read: 0, cache_write: 0 } }))
}

test('flags prints one line per flag and a summary', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', waitEvents())
  const { env, out } = harness(files)
  expect(await FlagsCommand.run(['demo'], env)).toBe(0)
  const line = lineWith(out, 'idle_wait')
  expect(line).toContain('s1/t1')
  expect(line).toContain('tool_call -> tool_call')
  expect(line.split(' | ')).toHaveLength(4)
  expect(out.join('\n')).toContain('idle_wait=3')
})

test('proposals prints each proposal with id, target and text', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', costEvents())
  const { env, out } = harness(files)
  expect(await ProposalsCommand.run(['demo'], env)).toBe(0)
  const line = lineWith(out, COST_TEXT)
  expect(line).toContain('~/.claude/CLAUDE.md')
  expect(line.split(' | ')[0]).toMatch(/^[0-9a-f]{8}$/)
})

test('compare prints the stage table for two cases', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', waitEvents())
  await seed(files, 'other', [ev(1, { case: 'other', run_id: 'r2' })])
  const { env, out } = harness(files)
  expect(await CompareCommand.run(['demo', 'other'], env)).toBe(0)
  expect(out[0]).toMatch(/stage.*a ms.*b ms.*delta.*tokens.*loops/)
  expect(out.join('\n')).toContain('Build')
})

test('compare covers each whole project, not only its latest run, and names a project it does not know', async () => {
  const files = new MemoryFileStore()
  const last = ev(9, { case: 'demo', run_id: 'r-last', event_type: 'commit', raw_tool: '', tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 } })
  await seed(files, 'demo', [...costEvents(), last])
  await seed(files, 'other', [ev(1, { case: 'other', run_id: 'r2' })])
  const { env, out, err } = harness(files)
  expect(await CompareCommand.run(['demo', 'other'], env)).toBe(0)
  expect(Number(out[1].split(' | ')[4])).toBeLessThan(0)
  expect(await CompareCommand.run(['demo', 'nothere'], env)).toBe(1)
  expect(err.join('\n')).toContain('no events found for nothere')
})

test('apply with a wrong answer writes nothing and exits 1', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', costEvents())
  await files.write(`${home}/${CLAUDE_MD_REL}`, '# Notes\n')
  const id = await proposalId(files)
  const { env, out } = harness(files, { readLine: async () => 'yes' })
  expect(await ApplyCommand.run([id, '--case', 'demo', '--text', COST_TEXT], env)).toBe(1)
  expect(lineWith(out, `Type APPLY ${id} to write it:`)).toBeDefined()
  expect(await files.read(`${home}/${CLAUDE_MD_REL}`)).toBe('# Notes\n')
  expect(out.join('\n')).toContain('nothing written')
})

test('apply with the exact answer appends the bullet', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', costEvents())
  await files.write(`${home}/${CLAUDE_MD_REL}`, '# Notes\n')
  const id = await proposalId(files)
  const { env } = harness(files, { readLine: async () => `APPLY ${id}` })
  expect(await ApplyCommand.run([id, '--case', 'demo', '--text', COST_TEXT], env)).toBe(0)
  expect(await files.read(`${home}/${CLAUDE_MD_REL}`)).toContain(`- ${COST_TEXT}`)
})

test('apply with stdin closed writes nothing and exits 1', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', costEvents())
  await files.write(`${home}/${CLAUDE_MD_REL}`, '# Notes\n')
  const id = await proposalId(files)
  const { env, out } = harness(files, { readLine: async () => null })
  expect(await ApplyCommand.run([id, '--case', 'demo', '--text', COST_TEXT], env)).toBe(1)
  expect(await files.read(`${home}/${CLAUDE_MD_REL}`)).toBe('# Notes\n')
  expect(out.join('\n')).toContain('nothing written')
})

test('apply with an unknown proposal id exits 1 and writes nothing', async () => {
  const files = new MemoryFileStore()
  await seed(files, 'demo', costEvents())
  await files.write(`${home}/${CLAUDE_MD_REL}`, '# Notes\n')
  const { env, err } = harness(files, { readLine: async () => 'APPLY deadbeef' })
  expect(await ApplyCommand.run(['deadbeef', '--case', 'demo', '--text', COST_TEXT], env)).toBe(1)
  expect(err.join('\n')).toContain('no proposal deadbeef')
  expect(await files.read(`${home}/${CLAUDE_MD_REL}`)).toBe('# Notes\n')
})

async function proposalId(files: MemoryFileStore): Promise<string> {
  const { env, out } = harness(files)
  await ProposalsCommand.run(['demo'], env)
  return lineWith(out, COST_TEXT).split(' | ')[0]
}

test('a session with no manifest gets inferred stages, compared in working order', async () => {
  const files = new MemoryFileStore()
  const at = { run_id: 'demo:2026-12-17', stage: 'Requirements', command_head: '' }
  await seed(files, 'demo', [ev(1, { ...at, raw_tool: 'Read' }), ev(2, { ...at, raw_tool: 'Edit', file_paths: ['/a.ts'] })])
  const { env } = harness(files)
  const { config } = await CaseData.config(env)
  const events = await CaseData.events(env, 'demo', config)
  expect(events.map((e) => e.stage)).toEqual(['Explore', 'Build'])
  expect(CaseAnalysis.summary(events, config).stages.map((s) => s.stage)).toEqual(['Explore', 'Build'])
})
