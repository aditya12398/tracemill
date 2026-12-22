import { beforeEach, expect, test } from 'bun:test'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { call } from '../mining/mining-test-data'
import type { CliEnv } from './cli-env'
import { GuardsCommand } from './guards-command'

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

/** each session is one file with its own events */
async function seed(sessions: ProcessEvent[][], caseName = 'demo'): Promise<void> {
  for (const [i, steps] of sessions.entries()) {
    const events = steps.map((e, k) => ({ ...e, id: `s${i}:${k}`, session_id: `s${i}`, task_id: 'task', case: caseName, ts: NOW + i * 100_000 + k * 1000 }))
    await files.write(`${ROOT}/${caseName}/s${i}.jsonl`, events.map((e) => EventLine.serialize(e) + '\n').join(''))
  }
}

const editFail = (): ProcessEvent => call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error', tokens: 5 })
const editOk = (): ProcessEvent => call({ tool: 'Edit', path: 'src/a.ts', tokens: 10 })
const readOk = (): ProcessEvent => call({ tool: 'Read', path: 'src/a.ts', tokens: 10 })
const commitOk = (): ProcessEvent => call({ tool: 'Bash', head: 'git', sub: 'commit', tokens: 10 })
const testOk = (): ProcessEvent => call({ tool: 'Bash', head: 'bun', sub: 'test', tokens: 10 })

/** 11 sessions whose first edit fails without a read, 1 whose edit works without a read, 3 that read first */
function readFixture(): ProcessEvent[][] {
  return [
    ...Array.from({ length: 11 }, () => [editFail()]),
    [editOk()],
    ...Array.from({ length: 3 }, () => [readOk(), editOk()]),
  ]
}

test('guards: text names the guard, its past counts and the verdict', async () => {
  await seed(readFixture())
  expect(await GuardsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out.join('\n')).toBe([
    'Guards that would fit demo',
    '1. Read a file before editing it',
    '   In your past sessions it would have stepped in 12 times: 11 on steps that failed, 1 on a step that worked.',
    '   Verdict: worth trying.',
    'Nothing is turned on. These numbers come from past logs; a live run can differ, because a stopped step changes what comes next.',
  ].join('\n'))
  expect(out.join('\n')).not.toContain('src/a.ts')
  expect(err).toEqual([])
})

test('guards: an ask guard says how often it would ask, and leaves the choice to the user', async () => {
  const sessions = [...Array.from({ length: 12 }, () => [commitOk()]), [testOk()]]
  await seed(sessions)
  expect(await GuardsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out.join('\n')).toBe([
    'Guards that would fit demo',
    '1. Run tests before a commit',
    '   In your past sessions it would have asked on 12 of 12 such steps.',
    '   Verdict: your choice, the logs cannot say if it helps.',
    'Nothing is turned on. These numbers come from past logs; a live run can differ, because a stopped step changes what comes next.',
  ].join('\n'))
})

test('guards: json has the case and each guard with its replay and verdict', async () => {
  await seed(readFixture())
  expect(await GuardsCommand.run(['demo', '--json', '--root', ROOT], env())).toBe(0)
  const data = JSON.parse(out.join('\n'))
  expect(Object.keys(data)).toEqual(['case', 'guards'])
  expect(data.case).toBe('demo')
  expect(data.guards.length).toBe(1)
  expect(data.guards[0].rule.id).toBe('read-before-edit')
  expect(data.guards[0].replay.caught).toBe(11)
  expect(data.guards[0].replay.falseAlarms).toBe(1)
  expect(data.guards[0].verdict).toBe('worth trying')
})

test('guards: clean logs say no guard fits', async () => {
  await seed([[readOk(), editOk()], [readOk(), editOk(), testOk()]])
  expect(await GuardsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out).toEqual(['No guard fits what the logs show.'])
})

test('guards: too few cases says so', async () => {
  await seed(readFixture().slice(0, 3))
  expect(await GuardsCommand.run(['demo', '--root', ROOT], env())).toBe(0)
  expect(out.join('\n')).toContain('Verdict: too few cases to say.')
})

test('guards: an unknown or empty case prints a plain line and exits 1', async () => {
  expect(await GuardsCommand.run(['nothere', '--root', ROOT], env())).toBe(1)
  expect(err).toEqual(['No events for nothere.'])
  expect(out).toEqual([])
})

test('guards: no case gives usage and exits 2', async () => {
  expect(await GuardsCommand.run([], env())).toBe(2)
  expect(err[0]).toContain('usage: guards <case>')
})
