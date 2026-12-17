import { describe, expect, test } from 'bun:test'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { FlagFinder } from './flag-finder'
import type { Flag, FlagInput } from './flags'
import { HandoffGapFlag } from './handoff-gap-flag'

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
const input = (allEvents: ProcessEvent[]): FlagInput => ({ traces: [], allEvents, mapper, config: DEFAULT_CONFIG })

const compaction = (id: string, ts: number): ProcessEvent => ev({ id, ts, event_type: 'context_loss', context_loss_kind: 'compaction' })
const agentReturn = (id: string, ts: number): ProcessEvent => ev({ id, ts, event_type: 'agent_return', actor: { kind: 'agent', agent_id: 'a1' }, agent_id: 'a1' })
const call = (id: string, ts: number, status: 'ok' | 'fail' = 'ok'): ProcessEvent => ev({ id, ts, raw_tool: 'Bash', command_head: 'ls', outcome: { status } })
const correction = (id: string, ts: number): ProcessEvent => ev({ id, ts, event_type: 'user_prompt', prompt_tag: 'correction' })
const read = (id: string, ts: number, path: string): ProcessEvent => ev({ id, ts, raw_tool: 'Read', file_paths: [path] })
const okCalls = (prefix: string, n: number, startTs: number): ProcessEvent[] =>
  Array.from({ length: n }, (_, i) => call(`${prefix}${i}`, startTs + i))

const gaps = (flags: Flag[]): Flag[] => flags.filter((f) => f.kind === 'handoff_gap')

describe('handoff gap: failed step after a handoff', () => {
  test('a failed call after compaction is one finding with the handoff first in the evidence', () => {
    const flags = gaps(HandoffGapFlag.find(input([compaction('h', 0), call('a', 1), call('f', 2, 'fail')])))
    expect(flags.length).toBe(1)
    expect(flags[0].label).toBe('failed')
    expect(flags[0].evidence).toEqual(['h', 'f'])
    expect(flags[0].measure).toBe(1)
    expect(flags[0].unit).toBe('count')
    expect(flags[0].trace_id).toBe('s1/T-1')
    expect(flags[0].at).toBe(2)
    expect(flags[0].id).toBe('handoff_gap:s1:h')
  })

  test('a failed call after an agent return is flagged too', () => {
    const flags = gaps(HandoffGapFlag.find(input([agentReturn('h', 0), call('f', 1, 'fail')])))
    expect(flags.map((f) => f.label)).toEqual(['failed'])
  })

  test('the fifth call is in the window and the sixth is not', () => {
    const fifth = gaps(HandoffGapFlag.find(input([compaction('h', 0), ...okCalls('a', 4, 1), call('f', 5, 'fail')])))
    expect(fifth.map((f) => f.label)).toEqual(['failed'])
    const sixth = gaps(HandoffGapFlag.find(input([compaction('h', 0), ...okCalls('a', 5, 1), call('f', 6, 'fail')])))
    expect(sixth).toEqual([])
  })

  test('a handoff with nothing after it is not flagged', () => {
    expect(gaps(HandoffGapFlag.find(input([compaction('h', 0)])))).toEqual([])
  })

  test('a log with no tool calls is not flagged', () => {
    expect(gaps(HandoffGapFlag.find(input([compaction('h', 0), ev({ id: 'p', ts: 1, event_type: 'user_prompt', prompt_tag: 'new_request' })])))).toEqual([])
  })

  test('a handoff followed by a call that is not failed is not flagged', () => {
    expect(gaps(HandoffGapFlag.find(input([compaction('h', 0), call('a', 1)])))).toEqual([])
  })
})

describe('handoff gap: correction after a handoff', () => {
  test('a correction prompt inside the window is labelled corrected', () => {
    const flags = gaps(HandoffGapFlag.find(input([agentReturn('h', 0), call('a', 1), correction('p', 2)])))
    expect(flags.map((f) => f.label)).toEqual(['corrected'])
    expect(flags[0].evidence).toEqual(['h', 'p'])
  })

  test('a correction after the fifth call is not counted', () => {
    expect(gaps(HandoffGapFlag.find(input([compaction('h', 0), ...okCalls('a', 5, 1), correction('p', 10)])))).toEqual([])
  })
})

describe('handoff gap: files read again after a handoff', () => {
  test('two rereads of a file read before the handoff are flagged with every reread as evidence', () => {
    const events = [read('r0', 0, 'src/a.ts'), compaction('h', 5), read('r1', 6, 'src/a.ts'), read('r2', 7, 'src/a.ts')]
    const flags = gaps(HandoffGapFlag.find(input(events)))
    expect(flags.map((f) => f.label)).toEqual(['reread'])
    expect(flags[0].measure).toBe(2)
    expect(flags[0].evidence).toEqual(['h', 'r1', 'r2'])
  })

  test('one reread is not enough', () => {
    const events = [read('r0', 0, 'src/a.ts'), compaction('h', 5), read('r1', 6, 'src/a.ts')]
    expect(gaps(HandoffGapFlag.find(input(events)))).toEqual([])
  })

  test('files first read after the handoff do not count as rereads', () => {
    const events = [compaction('h', 0), read('r1', 1, 'src/a.ts'), read('r2', 2, 'src/a.ts')]
    expect(gaps(HandoffGapFlag.find(input(events)))).toEqual([])
  })
})

describe('handoff gap: several triggers and several handoffs', () => {
  test('all three triggers give one label in the order failed, corrected, reread', () => {
    const events = [
      read('r0', 0, 'src/a.ts'),
      compaction('h', 5),
      call('f', 6, 'fail'),
      correction('p', 7),
      read('r1', 8, 'src/a.ts'),
      read('r2', 9, 'src/a.ts'),
    ]
    const flags = gaps(HandoffGapFlag.find(input(events)))
    expect(flags.length).toBe(1)
    expect(flags[0].label).toBe('failed+corrected+reread')
    expect(flags[0].measure).toBe(4)
    expect(flags[0].evidence).toEqual(['h', 'f', 'p', 'r1', 'r2'])
  })

  test('a handoff close to the next one stops at it, and the next one has its own finding', () => {
    const events = [compaction('h1', 0), call('a', 1), agentReturn('h2', 2), call('b', 3, 'fail')]
    const flags = gaps(HandoffGapFlag.find(input(events)))
    expect(flags.length).toBe(1)
    expect(flags[0].id).toBe('handoff_gap:s1:h2')
    expect(flags[0].evidence).toEqual(['h2', 'b'])
  })

  test('a failed call before the next handoff still counts for the first one', () => {
    const events = [compaction('h1', 0), call('f', 1, 'fail'), agentReturn('h2', 2), call('b', 3)]
    const flags = gaps(HandoffGapFlag.find(input(events)))
    expect(flags.map((f) => f.id)).toEqual(['handoff_gap:s1:h1'])
  })

  test('handoffs in another session are not in the window', () => {
    const other = ev({ id: 'o', ts: 1, session_id: 's2', raw_tool: 'Bash', command_head: 'ls', outcome: { status: 'fail' } })
    expect(gaps(HandoffGapFlag.find(input([compaction('h', 0), other])))).toEqual([])
  })
})

describe('handoff gap: wiring', () => {
  test('FlagFinder.all includes handoff gap findings', () => {
    const all = FlagFinder.all(input([compaction('h', 0), call('f', 1, 'fail')]))
    expect(all.some((f) => f.kind === 'handoff_gap')).toBe(true)
  })
})
