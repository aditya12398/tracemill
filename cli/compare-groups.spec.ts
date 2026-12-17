import { expect, test } from 'bun:test'

import type { CliEnv } from './commands/cli-env'
import { CompareCommand } from './commands/compare-command'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'
import { EventStore } from '../hooks/process/event-store'
import { DEFAULT_CONFIG } from '../hooks/process/config'
import type { ProcessEvent } from '../hooks/process/event'

const PIPE = '/pipe'
const ROOT = '/pipe/events'
const MD_HEADER = '| harness | model | problem_class | tasks | finished_tasks | finish_rate | loops_per_task | rework_per_task | detours_per_task | steps_to_finish |'
const CSV_HEADER = 'harness,model,problem_class,tasks,finished_tasks,finish_rate,loops_per_task,rework_per_task,detours_per_task,steps_to_finish'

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
    raw_tool: 'Read',
    command_head: '',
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

// Session s1, task t1, model m1, branch main: two reads then a commit (finished, 2 steps).
// Session s2, task t2, model m2, branch =x|y: two reads, no commit (not finished).
function dataset(): ProcessEvent[] {
  const s1 = { session_id: 's1', task_id: 't1', run_id: 'r1', actor: { kind: 'main' as const, model: 'm1' } }
  const s2 = { session_id: 's2', task_id: 't2', run_id: 'r2', actor: { kind: 'main' as const, model: 'm2' } }
  return [
    ev(1, s1),
    ev(2, s1),
    ev(3, { ...s1, event_type: 'commit', raw_tool: '', command_head: '', commit_sha: 'abc123' }),
    ev(4, { ...s2, id: 's2:4' }),
    ev(5, { ...s2, id: 's2:5' }),
  ]
}

async function seed(files: MemoryFileStore, events: ProcessEvent[]): Promise<void> {
  await new EventStore({ files, root: ROOT, config: DEFAULT_CONFIG, warn: () => {} }).append('demo', 's1', events)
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
    sessionBranches: async (ids) => Object.fromEntries(Object.entries({ s1: 'main', s2: '=x|y' }).filter(([id]) => ids.includes(id))),
    ...over,
  }
  return { env, out, err }
}

/** a process config where two tasks are enough to show figures */
async function lowTooFew(files: MemoryFileStore): Promise<void> {
  await files.write(`${PIPE}/process-config.json`, JSON.stringify({ thresholds: { too_few: 1 } }))
}

async function fixture(lowered = true): Promise<MemoryFileStore> {
  const files = new MemoryFileStore()
  await seed(files, dataset())
  if (lowered) await lowTooFew(files)
  return files
}

test('md by model: exact header and the all row of m1', async () => {
  const { env, out } = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'model'], env)).toBe(0)
  const lines = out[0]!.split('\n')
  expect(lines[0]).toBe(MD_HEADER)
  expect(lines[2]).toBe('| claude-code | m1 | all | 1 | 1 | 100% | 0.00 | — | 0.00 (loops only) | 2 |')
  expect(out[0]!.endsWith('\n')).toBe(false)
})

test('md is the default format', async () => {
  const a = harness(await fixture())
  const b = harness(await fixture())
  await CompareCommand.run(['demo', '--by', 'model'], a.env)
  await CompareCommand.run(['demo', '--by', 'model', '--format', 'md'], b.env)
  expect(a.out).toEqual(b.out)
})

test('too few with the default threshold of 5', async () => {
  const { env, out } = harness(await fixture(false))
  expect(await CompareCommand.run(['demo', '--by', 'model'], env)).toBe(0)
  expect(out[0]!.split('\n')[2]).toBe('| claude-code | m1 | all | 1 | 1 | too few | too few | too few | too few | too few |')
})

test('csv by branch: branch first, side labelled, formula-safe and unfinished cells empty', async () => {
  const { env, out } = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'branch', '--format', 'csv'], env)).toBe(0)
  const lines = out[0]!.split('\n')
  expect(lines[0]).toBe(`branch,${CSV_HEADER}`)
  expect(lines[1]).toBe(`'=x|y,claude-code,m2,all,1,0,0,0,,0,`)
  expect(lines[2]).toBe('main,claude-code,m1,all,1,1,1,0,,0,2')
})

test('json by model: an array of objects with the exact keys', async () => {
  const { env, out } = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'model', '--format', 'json'], env)).toBe(0)
  const rows = JSON.parse(out[0]!) as Record<string, unknown>[]
  expect(rows[0]).toEqual({
    harness: 'claude-code', model: 'm1', problem_class: 'all', tasks: 1, finished_tasks: 1, finish_rate: 1,
    loops_per_task: 0, rework_per_task: null, detours_per_task: 0, steps_to_finish: 2,
  })
})

test('--sides keeps only the named side', async () => {
  const { env, out } = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'model', '--sides', 'm1'], env)).toBe(0)
  expect(out[0]).toContain('| m1 |')
  expect(out[0]).not.toContain('m2')
})

test('--only narrows the tasks before the comparison', async () => {
  const { env, out } = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'model', '--only', 'branch=main'], env)).toBe(0)
  expect(out[0]).toContain('| m1 |')
  expect(out[0]).not.toContain('m2')
})

test('no branch data: header only, a message on err, exit 0', async () => {
  const { env, out, err } = harness(await fixture(), { sessionBranches: undefined })
  expect(await CompareCommand.run(['demo', '--by', 'branch'], env)).toBe(0)
  expect(out[0]!.split('\n').length).toBe(2)
  expect(out[0]!.split('\n')[0]!.startsWith('| branch | harness |')).toBe(true)
  expect(err).toContain('no branch is known for these sessions')
})

test('the old two-case form still prints the stage table', async () => {
  const files = await fixture()
  await new EventStore({ files, root: ROOT, config: DEFAULT_CONFIG, warn: () => {} }).append('other', 's1', [ev(1, { case: 'other', run_id: 'r2' })])
  const { env, out } = harness(files)
  expect(await CompareCommand.run(['demo', 'other'], env)).toBe(0)
  expect(out[0]).toMatch(/^stage \| a ms \| b ms/)
})

test('usage with exit 2 for bad or missing arguments', async () => {
  const cases: string[][] = [
    ['demo', '--by'],
    ['demo', '--by', 'group'],
    ['demo', '--by', 'nope'],
    ['demo', '--by', 'model', '--format', 'xml'],
    ['demo', '--by', 'model', '--only', 'nope'],
    ['demo', '--by', 'model', '--only', 'nope=m1'],
    ['demo', 'other', '--by', 'model'],
    ['--by', 'model'],
  ]
  for (const args of cases) {
    const { env, err } = harness(await fixture())
    expect(await CompareCommand.run(args, env)).toBe(2)
    expect(err.join('\n')).toContain('usage')
  }
})

test('an unknown side or value prints the comparison error and exits 1', async () => {
  const bad = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'model', '--sides', 'zz'], bad.env)).toBe(1)
  expect(bad.err[0]).toContain('unknown model "zz"')
  const value = harness(await fixture())
  expect(await CompareCommand.run(['demo', '--by', 'model', '--only', 'model=zz'], value.env)).toBe(1)
  expect(value.err[0]).toContain('unknown model "zz"')
})

test('no events exits 1', async () => {
  const { env, err } = harness(await fixture())
  expect(await CompareCommand.run(['ghost', '--by', 'model'], env)).toBe(1)
  expect(err).toContain('no events found for ghost')
})
