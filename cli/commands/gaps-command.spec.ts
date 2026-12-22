import { beforeEach, expect, test } from 'bun:test'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { call } from '../mining/mining-test-data'
import type { CliEnv } from './cli-env'
import { GapsCommand } from './gaps-command'

const ROOT = '/events'
const NOW = 1_700_100_000_000

let files: MemoryFileStore
let out: string[]
let err: string[]

beforeEach(() => {
  files = new MemoryFileStore()
  out = []
  err = []
})

function env(): CliEnv {
  return { pipelineDir: '/pipeline', eventsRoot: ROOT, out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => NOW }
}

/** each task is one session file with its own events */
async function seed(tasks: ProcessEvent[][], caseName = 'demo'): Promise<void> {
  for (const [i, steps] of tasks.entries()) {
    const events = steps.map((e, k) => ({ ...e, id: `t${i}:${k}`, session_id: `s${i}`, task_id: 'task', case: caseName, ts: NOW + i * 100_000 + k * 1000 }))
    await files.write(`${ROOT}/${caseName}/s${i}.jsonl`, events.map((e) => EventLine.serialize(e) + '\n').join(''))
  }
}

const readOk = (): ProcessEvent => call({ tool: 'Read', path: 'src/a.ts', tokens: 10 })
const editOk = (): ProcessEvent => call({ tool: 'Edit', path: 'src/a.ts', tokens: 10 })
const testOk = (): ProcessEvent => call({ tool: 'Bash', head: 'bun', sub: 'test', tokens: 10 })
const editFail = (tool = 'Edit'): ProcessEvent => call({ tool, path: 'src/a.ts', status: 'fail', friction: 'tool_error', tokens: 5 })
const commit = (): ProcessEvent => ({ ...call({ tool: 'Bash', head: 'git', sub: 'commit' }), event_type: 'commit', commit_sha: 'abc123' })

/** 12 failing tasks (the last edit fails with a tool error) and 12 committed ones */
function cohort(): ProcessEvent[][] {
  return [
    ...Array.from({ length: 12 }, () => [readOk(), editOk(), testOk(), editFail()]),
    ...Array.from({ length: 12 }, () => [readOk(), editOk(), testOk(), commit()]),
  ]
}

test('gaps: text lists repeated mistakes, repeated work and what goes with failed tasks', async () => {
  await seed(cohort())
  expect(await GapsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  const text = out.join('\n')
  expect(text).toContain('Repeated mistakes in demo (24 tasks looked at)')
  expect(text).toContain('1. Edit on .ts files hit a tool error. Seen 12 times in 12 tasks. About 60 tokens spent until it worked again.')
  expect(text).toContain('   Could help: a safer tool for this step.')
  expect(text).toContain('Work you repeat')
  expect(text).toContain('1. Read .ts, Edit .ts, bun test. In 24 tasks. About 30 tokens each time. The commands in it could run as one.')
  expect(text).toContain('What goes with failed tasks')
  expect(text).toContain('Run tests then directly Edit code: in 12 of 12 failed tasks, 0 of 12 good ones.')
  expect(text).toContain('These come from your logs. They show what happens together, not what causes it.')
  expect(text).not.toContain('src/a.ts')
  expect(err).toEqual([])
})

test('gaps: json has every part', async () => {
  await seed(cohort())
  expect(await GapsCommand.run(['demo', '--json', '--root', ROOT], env())).toBe(0)
  const data = JSON.parse(out.join('\n'))
  expect(Object.keys(data)).toEqual(['case', 'tasks', 'mistakes', 'routines', 'contrast', 'gaps'])
  expect(data.case).toBe('demo')
  expect(data.tasks).toBe(24)
  expect(data.gaps[0].part).toBe('tool')
  expect(data.gaps[0].basis).toBe('observed')
})

test('gaps: too few finished tasks to compare says so', async () => {
  await seed(cohort().slice(0, 3))
  expect(await GapsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out.join('\n')).toContain('Not enough finished tasks to compare (needs 10 good and 10 failed).')
})

test('gaps: an unknown or empty case prints a plain line and exits 1', async () => {
  expect(await GapsCommand.run(['nothere', '--root', ROOT], env())).toBe(1)
  expect(err).toEqual(['No events for nothere.'])
  expect(out).toEqual([])
})

test('gaps: no case gives usage and exits 2', async () => {
  expect(await GapsCommand.run([], env())).toBe(2)
  expect(err[0]).toContain('usage: gaps <case>')
})

test('gaps: escape codes in log text print clean', async () => {
  await seed(cohort().map((steps) => steps.map((e) => (e.raw_tool === 'Edit' ? { ...e, raw_tool: 'Edit\u001b[2J\u0007' } : e))))
  expect(await GapsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out.join('\n')).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/)
})

test('gaps: a known error kind gives the label words and the specific gap', async () => {
  const fail = (): ProcessEvent => call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error', error: 'file_not_read', tokens: 5 })
  await seed(Array.from({ length: 12 }, () => [readOk(), fail(), testOk(), editOk()]))
  expect(await GapsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  const text = out.join('\n')
  expect(text).toContain('1. Edit on .ts files: the file was not read first. Seen 12 times in 12 tasks.')
  expect(text).toContain('   Could help: a guard that reads the file before an edit.')
})

test('gaps: tokens the log does not hold are not measured, never 0', async () => {
  const bare = (e: ProcessEvent): ProcessEvent => ({ ...e, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 } })
  await seed(cohort().map((steps) => steps.map(bare)))
  expect(await GapsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out.join('\n')).toContain('Seen 12 times in 12 tasks. Tokens not measured.')
  expect(out.join('\n')).not.toContain('About 0')
  out = []
  await GapsCommand.run(['demo', '--json', '--root', ROOT], env())
  const data = JSON.parse(out.join('\n'))
  expect([data.mistakes[0].tokensSpent, data.gaps[0].tokensSpent, data.routines[0].tokensPerRun]).toEqual([null, null, null])
})
