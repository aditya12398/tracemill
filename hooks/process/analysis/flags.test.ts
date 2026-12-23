import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { ContextBreakFlag } from './context-break-flag'
import { DeviationFlag } from './deviation-flag'
import { FlagFinder } from './flag-finder'
import type { Flag, FlagInput } from './flags'
import { HighCostFlag } from './high-cost-flag'
import { IdleWaitFlag } from './idle-wait-flag'
import { LoopFlag } from './loop-flag'
import { ReworkFlag } from './rework-flag'
import type { Trace } from './trace-builder'

// these tests are about counting and drawing loops, so any repeat counts; loop-rule.spec.ts covers what qualifies
const ANY_REPEAT = { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, loopFailures: 0 } }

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

const input = (traces: Trace[], allEvents: ProcessEvent[] = [], config = ANY_REPEAT): FlagInput => ({ traces, allEvents, mapper, config })

const task = (id: string, events: ProcessEvent[]): Trace => ({ id, level: 'task', events })
const run = (id: string, events: ProcessEvent[]): Trace => ({ id, level: 'run', events })

const read = (id: string, ts: number, over: Partial<ProcessEvent> = {}): ProcessEvent => ev({ id, ts, raw_tool: 'Read', ...over })

const pytest = (id: string, ts: number, over: Partial<ProcessEvent> = {}): ProcessEvent =>
  ev({ id, ts, raw_tool: 'Bash', command_head: 'pytest', ...over })

const move = (id: string, ts: number, stage: string): ProcessEvent => ev({ id, ts, stage, event_type: 'stage_move', intent: `moved on to ${stage}` })

const kinds = (flags: Flag[]): string[] => flags.map((f) => f.kind)

test('idle gap exactly at idleMs is not flagged, one ms over is', () => {
  const gap = (ms: number, id: string) => task(id, [read(`${id}:a`, 0), read(`${id}:b`, ms)])
  const flags = IdleWaitFlag.find(input([gap(599000, 'g1'), gap(600000, 'g2'), gap(600001, 'g3')]))
  expect(flags.length).toBe(1)
  expect(flags[0].trace_id).toBe('g3')
  expect(flags[0].measure).toBe(600001)
  expect(flags[0].unit).toBe('ms')
  expect(flags[0].kind).toBe('idle_wait')
  expect(flags[0].id).toBe('idle_wait:g3:g3:a')
})

test('idle gap before a user prompt or after an agent return or decision is user_wait', () => {
  const before = task('p1', [read('p1:a', 0), ev({ id: 'p1:b', ts: 700000, event_type: 'user_prompt', prompt_tag: 'new_request' })])
  const afterReturn = task('p2', [ev({ id: 'p2:a', ts: 0, event_type: 'agent_return' }), read('p2:b', 700000)])
  const afterDecision = task('p3', [ev({ id: 'p3:a', ts: 0, event_type: 'decision' }), read('p3:b', 700000)])
  const flags = IdleWaitFlag.find(input([before, afterReturn, afterDecision]))
  expect(kinds(flags)).toEqual(['user_wait', 'user_wait', 'user_wait'])
  expect(flags.map((f) => f.measure)).toEqual([700000, 700000, 700000])
})

test('a trace with one event produces no idle, loop or cost flags', () => {
  const one = task('one', [read('one:a', 0)])
  expect(IdleWaitFlag.find(input([one])).length).toBe(0)
  expect(LoopFlag.find(input([one])).length).toBe(0)
  expect(HighCostFlag.find(input([one])).length).toBe(0)
})

test('loop: activity repeated 2 times is not flagged, 3 and 5 are, with counts as measures', () => {
  const repeats = (id: string, n: number) => task(id, Array.from({ length: n }, (_, i) => pytest(`${id}:${i}`, i * 1000)))
  const flags = LoopFlag.find(input([repeats('r2', 2), repeats('r3', 3), repeats('r5', 5)]))
  expect(flags.map((f) => f.trace_id)).toEqual(['r3', 'r5'])
  expect(flags.map((f) => f.measure)).toEqual([3, 5])
  expect(flags.map((f) => f.unit)).toEqual(['count', 'count'])
  expect(flags[0].kind).toBe('loop')
  expect(flags[0].evidence).toEqual(['r3:0', 'r3:1', 'r3:2'])
})

test('loop: repeated model_turn events are not flagged', () => {
  const thinking = task('think', Array.from({ length: 5 }, (_, i) => ev({ id: `think:${i}`, ts: i, event_type: 'model_turn' })))
  expect(LoopFlag.find(input([thinking])).length).toBe(0)
})

test('loop: repeated stage moves are not loops', () => {
  const moves = task('mv', [move('mv:0', 0, 'Backend'), move('mv:1', 1000, 'Proof list'), move('mv:2', 2000, 'Backend'), move('mv:3', 3000, 'Proof list'), move('mv:4', 4000, 'Backend')])
  expect(LoopFlag.find(input([moves])).length).toBe(0)
})

test('rework: stage left and re-entered is rework with measure 1 and no loop flag', () => {
  const r = run('R1', [
    move('R1:0', 0, 'Specs+lookup'),
    move('R1:1', 1000, 'Backend'),
    move('R1:2', 2000, 'Specs+lookup'),
  ])
  const flags = ReworkFlag.find(input([r]))
  expect(flags.length).toBe(1)
  expect(flags[0].kind).toBe('rework')
  expect(flags[0].label).toBe('Specs+lookup')
  expect(flags[0].measure).toBe(1)
  expect(flags[0].unit).toBe('count')
  expect(LoopFlag.find(input([task('R1', r.events)])).length).toBe(0)
})

test('rework: a commit closes the work, so the next task entering the same stages is not rework', () => {
  const r = run('R3', [
    move('R3:0', 0, 'Build'), move('R3:1', 1000, 'Test'),
    ev({ id: 'R3:c', ts: 1500, event_type: 'commit' }),
    move('R3:2', 2000, 'Build'), move('R3:3', 3000, 'Test'),
    ev({ id: 'R3:g', ts: 3500, raw_tool: 'Bash', command_head: 'git', command_sub: 'commit' }),
    move('R3:4', 4000, 'Build'),
  ])
  expect(ReworkFlag.find(input([r])).length).toBe(0)
})

test('rework: the evidence is the returns only, so its count of steps is the number of times', () => {
  const r = run('R4', [move('R4:0', 0, 'Build'), move('R4:1', 1000, 'Test'), move('R4:2', 2000, 'Build'), move('R4:3', 3000, 'Test'), move('R4:4', 4000, 'Build')])
  const flags = ReworkFlag.find(input([r]))
  const build = flags.find((f) => f.label === 'Build')!
  expect(build.measure).toBe(2)
  expect(build.evidence).toEqual(['R4:2', 'R4:4'])
})

test('rework: a stage repeated in a row is not a move', () => {
  const r = run('R2', [move('R2:0', 0, 'Backend'), move('R2:1', 1000, 'Backend')])
  expect(ReworkFlag.find(input([r])).length).toBe(0)
})

test('high cost: 60k tokens with no yield is flagged', () => {
  const t = task('hc1', [read('hc1:a', 0, { tokens: { input: 60000, output: 0, cache_read: 0, cache_write: 0 } })])
  const flags = HighCostFlag.find(input([t]))
  expect(flags.length).toBe(1)
  expect(flags[0].kind).toBe('high_cost')
  expect(flags[0].measure).toBe(60000)
  expect(flags[0].unit).toBe('tokens')
  expect(flags[0].label).toContain('tokens')
})

test('high cost: tokens exactly at costTokens are not flagged', () => {
  const t = task('hc2', [read('hc2:a', 0, { tokens: { input: 50000, output: 0, cache_read: 0, cache_write: 0 } })])
  expect(HighCostFlag.find(input([t])).length).toBe(0)
})

test('high cost: the same 60k tokens with a commit is not flagged', () => {
  const t = task('hc3', [
    read('hc3:a', 0, { tokens: { input: 60000, output: 0, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'hc3:b', ts: 1000, event_type: 'commit', commit_sha: 'abc' }),
  ])
  expect(HighCostFlag.find(input([t])).length).toBe(0)
})

test('high cost: a Write or Edit with outcome ok is a yield', () => {
  const t = task('hc4', [
    read('hc4:a', 0, { tokens: { input: 60000, output: 0, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'hc4:b', ts: 1000, raw_tool: 'Edit', outcome: { status: 'ok' } }),
  ])
  expect(HighCostFlag.find(input([t])).length).toBe(0)
})

test('high cost: tests_passed rising from 5 to 8 is a yield', () => {
  const t = task('hc5', [
    pytest('hc5:a', 0, { tokens: { input: 30000, output: 0, cache_read: 0, cache_write: 0 }, outcome: { status: 'ok', tests_passed: 5 } }),
    pytest('hc5:b', 1000, { tokens: { input: 30000, output: 0, cache_read: 0, cache_write: 0 }, outcome: { status: 'ok', tests_passed: 8 } }),
  ])
  expect(HighCostFlag.find(input([t])).length).toBe(0)
})

test('high cost: 14 min with 1k tokens and no yield is not flagged, 16 min is', () => {
  const tokens = { input: 1000, output: 0, cache_read: 0, cache_write: 0 }
  // a step halfway, so no gap is long enough to count as time away
  const span = (ms: number, id: string) => task(id, [read(`${id}:a`, 0, { tokens }), read(`${id}:m`, ms / 2), read(`${id}:b`, ms)])
  const flags = HighCostFlag.find(input([span(14 * 60000, 'sp14'), span(16 * 60000, 'sp16')]))
  expect(flags.length).toBe(1)
  expect(flags[0].trace_id).toBe('sp16')
  expect(flags[0].unit).toBe('ms')
  expect(flags[0].measure).toBe(16 * 60000)
  expect(flags[0].label).toContain('ms')
})

test('deviation: a skip over non-allowed stages is flagged', () => {
  const r = run('D1', [
    move('D1:0', 0, 'Requirements'),
    move('D1:1', 1000, 'Visual scope'),
    move('D1:2', 2000, 'Plan+build'),
  ])
  const flags = DeviationFlag.find(input([r]))
  expect(flags.length).toBe(1)
  expect(flags[0].kind).toBe('deviation')
  expect(flags[0].label).toBe('Visual scope -> Plan+build')
})

test('deviation: an allowed loop and a skipped allowed stage are not flagged', () => {
  const base = [
    move('D2:0', 0, 'Requirements'),
    move('D2:1', 1000, 'Visual scope'),
    move('D2:2', 2000, 'Specs+lookup'),
    move('D2:3', 3000, 'Backend'),
    move('D2:4', 4000, 'Proof list'),
    move('D2:5', 5000, 'Plan+build'),
    move('D2:6', 6000, 'Test loop'),
    move('D2:7', 7000, 'Approvals'),
  ]
  const loop = run('D2', [...base, move('D2:8', 8000, 'Test loop')])
  const skipBeta = run('D3', [...base, move('D3:8', 8000, 'Release')])
  expect(DeviationFlag.find(input([loop])).length).toBe(0)
  expect(DeviationFlag.find(input([skipBeta])).length).toBe(0)
})

test('deviation: a run with no stage_move has no deviation flags', () => {
  const r = run('D4', [read('D4:a', 0), pytest('D4:b', 1000)])
  expect(DeviationFlag.find(input([r])).length).toBe(0)
})

test('deviation: first move from nothing and a repeated stage are never deviations', () => {
  const first = run('D5', [move('D5:0', 0, 'Plan+build')])
  const repeat = run('D6', [move('D6:0', 0, 'Visual scope'), move('D6:1', 1000, 'Visual scope')])
  expect(DeviationFlag.find(input([first, repeat])).length).toBe(0)
})

test('context_break: each context_loss event is flagged with its kind as label', () => {
  const loss = ev({ id: 'cl:1', ts: 5000, event_type: 'context_loss', context_loss_kind: 'compaction' })
  const flags = ContextBreakFlag.find(input([], [loss]))
  expect(flags.length).toBe(1)
  expect(flags[0].kind).toBe('context_break')
  expect(flags[0].label).toBe('compaction')
  expect(flags[0].measure).toBe(0)
  expect(flags[0].unit).toBe('count')
  expect(flags[0].evidence).toEqual(['cl:1'])
})

test('FlagFinder combines all kinds sorted by at', () => {
  const idle = task('f1', [read('f1:a', 0), read('f1:b', 700000)])
  const loss = ev({ id: 'f:cl', ts: 100, event_type: 'context_loss', context_loss_kind: 'restart' })
  const flags = FlagFinder.all(input([idle], [loss]))
  expect(kinds(flags)).toEqual(['context_break', 'idle_wait'])
  expect(flags[0].at).toBeLessThan(flags[1].at)
})

test('high cost: time away is not counted, only gaps up to idleMs', () => {
  const away = task('hc-away', [read('a:1', 0), read('a:2', 3_600_000)])
  expect(HighCostFlag.find(input([away])).length).toBe(0)
  const busy = task('hc-busy', [0, 1, 2, 3].map((n) => read(`b:${n}`, n * 300_001)).concat(read('b:4', 90_000_000)))
  const flags = HighCostFlag.find(input([busy]))
  expect(flags.map((f) => [f.measure, f.unit])).toEqual([[900_003, 'ms']])
})

test('loop: the evidence is the failing repeats, not the ok runs before them', () => {
  const runs = Array.from({ length: 6 }, (_, i) => ({ ...pytest(`ev:${i}`, i * 1000), outcome: { status: i < 3 ? 'ok' : 'fail' } }) as ProcessEvent)
  const flags = LoopFlag.find(input([task('ev', runs)]))
  expect(flags[0].evidence).toEqual(['ev:3', 'ev:4', 'ev:5'])
})

test('high cost: the evidence is the costliest events, not the first ones', () => {
  const big = DEFAULT_CONFIG.thresholds.costTokens
  const events = [
    ev({ id: 'c0', ts: 0, event_type: 'user_prompt' }),
    ev({ id: 'c1', ts: 1000, event_type: 'session_start' }),
    ev({ id: 'c2', ts: 2000, tokens: { input: big, output: 0, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'c3', ts: 3000, tokens: { input: 10, output: 0, cache_read: 0, cache_write: 0 } }),
  ]
  const flags = HighCostFlag.find(input([task('cost', events)]))
  expect(flags[0].evidence[0]).toBe('c2')
})
