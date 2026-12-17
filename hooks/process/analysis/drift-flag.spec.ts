import { describe, expect, test } from 'bun:test'

import { ActivityMapper } from '../activity-map'
import { ConfigLoader, DEFAULT_CONFIG, type ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import { DriftFlag } from './drift-flag'
import { FlagFinder } from './flag-finder'
import type { Flag, FlagInput } from './flags'
import type { Trace } from './trace-builder'

const ev = (over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1,
  id: 'e',
  ts: 0,
  run_id: 'r1',
  session_id: 's1',
  task_id: 'T-1',
  case: 'c',
  stage: 'Build',
  event_type: 'tool_call',
  raw_tool: '',
  command_head: '',
  command_sub: '',
  file_paths: [],
  actor: { kind: 'main' },
  intent: '',
  outcome: { status: 'ok' },
  tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
  duration_ms: 0,
  commit_sha: '',
  source: 'live',
  approximate: false,
  ...over,
})

const mapper = new ActivityMapper(DEFAULT_CONFIG.mapping)
const input = (events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): FlagInput => ({
  traces: [{ id: 'T', level: 'task', events } as Trace],
  allEvents: events,
  mapper,
  config,
})

const pytest = (id: string, ts: number, status: 'ok' | 'fail'): ProcessEvent =>
  ev({ id, ts, raw_tool: 'Bash', command_head: 'pytest', outcome: { status } })
const editTest = (id: string, ts: number, path = 'tests/test_app.py'): ProcessEvent => ev({ id, ts, raw_tool: 'Edit', file_paths: [path] })
const editSource = (id: string, ts: number): ProcessEvent => ev({ id, ts, raw_tool: 'Edit', file_paths: ['src/app.py'] })
const read = (id: string, ts: number, over: Partial<ProcessEvent> = {}): ProcessEvent => ev({ id, ts, raw_tool: 'Read', ...over })
const reads = (prefix: string, n: number, startTs = 0): ProcessEvent[] =>
  Array.from({ length: n }, (_, i) => read(`${prefix}${i}`, startTs + i))
const stall = (flags: Flag[]): Flag[] => flags.filter((f) => f.label === 'stall')
const testFirst = (flags: Flag[]): Flag[] => flags.filter((f) => f.label === 'test_first')
const withStall = (calls: number): ProcessConfig => ConfigLoader.merge({ thresholds: { stallCalls: calls } })

describe('drift: test edited right after a failed run', () => {
  test('a test edit straight after a failed run, with no source edit, is flagged', () => {
    const flags = DriftFlag.find(input([pytest('r', 0, 'fail'), editTest('t', 5)]))
    expect(flags.length).toBe(1)
    expect(flags[0].kind).toBe('drift')
    expect(flags[0].trace_id).toBe('T')
    expect(flags[0].label).toBe('test_first')
    expect(flags[0].evidence).toEqual(['r', 't'])
    expect(flags[0].measure).toBe(1)
    expect(flags[0].unit).toBe('count')
    expect(flags[0].at).toBe(5)
    expect(flags[0].id).toBe('drift:T:test_first:r')
  })

  test('other test file names count as tests too', () => {
    const names = ['spec/app.spec.ts', '__tests__/app.ts', 'pkg/test_app.py', 'pkg/app_test.py', 'pkg/app_test.go', 'src/app.test.tsx']
    for (const path of names) {
      expect(testFirst(DriftFlag.find(input([pytest('r', 0, 'fail'), editTest('t', 5, path)]))).length).toBe(1)
    }
  })

  test('a source edit before the test edit is not flagged', () => {
    const flags = DriftFlag.find(input([pytest('r', 0, 'fail'), editSource('s', 3), editTest('t', 5)]))
    expect(testFirst(flags)).toEqual([])
  })

  test('an edit that touches a source file and a test file is not flagged', () => {
    const both = ev({ id: 'b', ts: 5, raw_tool: 'Edit', file_paths: ['tests/test_app.py', 'src/app.py'] })
    expect(testFirst(DriftFlag.find(input([pytest('r', 0, 'fail'), both])))).toEqual([])
  })

  test('a passing run clears the failed run', () => {
    const flags = DriftFlag.find(input([pytest('r', 0, 'fail'), pytest('p', 2, 'ok'), editTest('t', 5)]))
    expect(testFirst(flags)).toEqual([])
  })

  test('an edit with no path is not an edit of a test', () => {
    const noPath = ev({ id: 'n', ts: 5, raw_tool: 'Edit', file_paths: [] })
    expect(testFirst(DriftFlag.find(input([pytest('r', 0, 'fail'), noPath])))).toEqual([])
  })

  test('one finding per failed run', () => {
    const flags = DriftFlag.find(input([pytest('r', 0, 'fail'), editTest('t', 5), editTest('u', 6)]))
    expect(testFirst(flags).length).toBe(1)
  })

  test('agent events are ignored', () => {
    const agentEdit = editTest('t', 5)
    agentEdit.actor = { kind: 'agent', agent_id: 'a1' }
    const agentRun = pytest('r', 0, 'fail')
    agentRun.actor = { kind: 'agent', agent_id: 'a1' }
    expect(testFirst(DriftFlag.find(input([agentRun, agentEdit])))).toEqual([])
  })
})

describe('drift: stall', () => {
  test('24 calls with no progress are not flagged, 25 are', () => {
    expect(stall(DriftFlag.find(input(reads('a', 24))))).toEqual([])
    const flags = stall(DriftFlag.find(input(reads('b', 25))))
    expect(flags.length).toBe(1)
    expect(flags[0].measure).toBe(25)
    expect(flags[0].unit).toBe('count')
    expect(flags[0].id).toBe('drift:T:stall:b0')
  })

  test('a stretch of 60 calls is one finding with measure 60 and the first call ids as evidence', () => {
    const flags = stall(DriftFlag.find(input(reads('c', 60))))
    expect(flags.length).toBe(1)
    expect(flags[0].measure).toBe(60)
    expect(flags[0].evidence.length).toBe(20)
    expect(flags[0].evidence[0]).toBe('c0')
    expect(flags[0].at).toBe(59)
  })

  test('an edit, a commit, a stage move or a passing run resets the count', () => {
    const progress: ProcessEvent[] = [
      editSource('x', 100),
      ev({ id: 'x', ts: 100, event_type: 'commit', commit_sha: 'abc' }),
      ev({ id: 'x', ts: 100, event_type: 'stage_move', stage: 'Test' }),
      pytest('x', 100, 'ok'),
    ]
    for (const reset of progress) {
      const flags = stall(DriftFlag.find(input([...reads('a', 20), reset, ...reads('b', 20, 200)])))
      expect(flags).toEqual([])
    }
  })

  test('a failed run is not progress, it is one more call in the stretch', () => {
    const flags = stall(DriftFlag.find(input([...reads('a', 20), pytest('f', 50, 'fail'), ...reads('b', 20, 200)])))
    expect(flags.length).toBe(1)
    expect(flags[0].measure).toBe(41)
  })

  test('agent calls are ignored', () => {
    const agent = reads('g', 30).map((e) => ({ ...e, actor: { kind: 'agent' as const, agent_id: 'a1' } }))
    expect(stall(DriftFlag.find(input(agent)))).toEqual([])
  })

  test('the threshold comes from thresholds.stallCalls', () => {
    expect(stall(DriftFlag.find(input(reads('a', 3), withStall(3))))[0].measure).toBe(3)
    expect(stall(DriftFlag.find(input(reads('b', 2), withStall(3))))).toEqual([])
  })

  test('an invalid thresholds.stallCalls falls back to 25', () => {
    for (const bad of [0, 2.5, -1, '30']) {
      const config = ConfigLoader.merge({ thresholds: { stallCalls: bad } })
      expect(config.thresholds.stallCalls).toBe(25)
    }
    expect(stall(DriftFlag.find(input(reads('a', 24), ConfigLoader.merge({ thresholds: { stallCalls: 0 } }))))).toEqual([])
  })
})

describe('drift: wiring', () => {
  test('FlagFinder.all includes drift findings', () => {
    const all = FlagFinder.all(input([pytest('r', 0, 'fail'), editTest('t', 5)]))
    expect(all.some((f) => f.kind === 'drift')).toBe(true)
  })
})
