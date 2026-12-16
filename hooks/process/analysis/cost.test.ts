import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { CostReport } from './cost'
import type { CostRow } from './cost'
import { RunComparison } from './comparison'
import type { RunSummary } from './comparison'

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
const config = { ...DEFAULT_CONFIG, stageOrder: ['Build', 'Test', 'Review'] }
const input = { mapper, config }

const sum = (rows: CostRow[], pick: (r: CostRow) => number): number => rows.reduce((n, r) => n + pick(r), 0)

const twenty: ProcessEvent[] = Array.from({ length: 20 }, (_, i) => {
  const even = i % 2 === 0
  return ev({
    id: `t${i}`,
    ts: i * 1000,
    stage: i < 10 ? 'Build' : 'Test',
    raw_tool: even ? 'Read' : 'Edit',
    file_paths: [],
    actor: even ? { kind: 'main', model: 'sonnet' } : { kind: 'agent', agent_type: 'implementer', model: 'haiku' },
    tokens: { input: i + 1, output: 2 * i, cache_read: 3, cache_write: i % 4 },
    duration_ms: 100 * (i + 1),
  })
})

const hand = { calls: 20, input: 210, output: 380, cache_read: 60, cache_write: 30, ms: 21000 }

test('cost rows by each dimension sum exactly to the total and to the hand sum', () => {
  const total = CostReport.total(twenty)
  expect(total.input).toBe(hand.input)
  expect(total.output).toBe(hand.output)
  expect(total.cache_read).toBe(hand.cache_read)
  expect(total.cache_write).toBe(hand.cache_write)
  expect(total.ms).toBe(hand.ms)
  expect(total.calls).toBe(hand.calls)
  for (const dim of ['activity', 'agent_type', 'model', 'stage'] as const) {
    const rows = CostReport.by(twenty, dim, mapper)
    expect(sum(rows, (r) => r.input)).toBe(hand.input)
    expect(sum(rows, (r) => r.output)).toBe(hand.output)
    expect(sum(rows, (r) => r.cache_read)).toBe(hand.cache_read)
    expect(sum(rows, (r) => r.cache_write)).toBe(hand.cache_write)
    expect(sum(rows, (r) => r.ms)).toBe(hand.ms)
    expect(sum(rows, (r) => r.calls)).toBe(hand.calls)
  }
})

test('cost by model and agent type match the hand sums, sorted by output desc', () => {
  const byModel = CostReport.by(twenty, 'model', mapper)
  expect(byModel.map((r) => r.key)).toEqual(['haiku', 'sonnet'])
  expect(byModel[0]).toEqual({ key: 'haiku', calls: 10, input: 110, output: 200, cache_read: 30, cache_write: 20, ms: 11000 })
  expect(byModel[1]).toEqual({ key: 'sonnet', calls: 10, input: 100, output: 180, cache_read: 30, cache_write: 10, ms: 10000 })
  const byAgent = CostReport.by(twenty, 'agent_type', mapper)
  expect(byAgent.map((r) => r.key)).toEqual(['implementer', 'main'])
  expect(byAgent[0].output).toBe(200)
  expect(byAgent[1].output).toBe(180)
})

test('cost by stage and activity keys', () => {
  const byStage = CostReport.by(twenty, 'stage', mapper)
  expect(byStage.map((r) => r.key).sort()).toEqual(['Build', 'Test'])
  const byActivity = CostReport.by(twenty, 'activity', mapper)
  expect(byActivity.map((r) => r.key).sort()).toEqual(['Edit code/source file', 'Read code/Read'])
})

test('cost keys fall back to main, unknown and a negative duration counts as 0', () => {
  const odd = [ev({ id: 'x', tokens: { input: 4, output: 1, cache_read: 0, cache_write: 0 }, duration_ms: -500 })]
  const rows = CostReport.by(odd, 'model', mapper)
  expect(rows[0].key).toBe('unknown')
  expect(CostReport.by(odd, 'agent_type', mapper)[0].key).toBe('main')
  expect(CostReport.total(odd).ms).toBe(0)
})

test('cost of no events is empty', () => {
  expect(CostReport.by([], 'stage', mapper).length).toBe(0)
  expect(CostReport.total([]).calls).toBe(0)
})

test('summarize: stage ms counts gaps, a 20-minute idle gap counts as 0', () => {
  const run = [
    ev({ id: 'a', ts: 0, stage: 'Build', raw_tool: 'Read', tokens: { input: 10, output: 5, cache_read: 0, cache_write: 2 } }),
    ev({ id: 'b', ts: 60000, stage: 'Build', raw_tool: 'Grep', tokens: { input: 1, output: 0, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'c', ts: 1260000, stage: 'Build', raw_tool: 'Glob' }),
    ev({ id: 'd', ts: 1320000, stage: 'Test', raw_tool: 'Edit', tokens: { input: 0, output: 7, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'x', ts: 0, run_id: 'other', stage: 'Build', tokens: { input: 999, output: 0, cache_read: 0, cache_write: 0 } }),
  ]
  const s = RunComparison.summarize(run, 'r1', input)
  expect(s.run_id).toBe('r1')
  expect(s.stages).toEqual([
    { stage: 'Build', ms: 60000, tokens: 18, loops: 0, rework: 0, flags: 1 },
    { stage: 'Test', ms: 60000, tokens: 7, loops: 0, rework: 0, flags: 0 },
  ])
  expect(s.total).toEqual({ ms: 120000, tokens: 25, loops: 0, flags: 1 })
})

test('summarize of no events has no stages and zero totals', () => {
  const s = RunComparison.summarize([], 'r1', input)
  expect(s.stages.length).toBe(0)
  expect(s.total).toEqual({ ms: 0, tokens: 0, loops: 0, flags: 0 })
})

test('compare: a stage only in b has a null a side and deltas equal to b', () => {
  const a: RunSummary = {
    run_id: 'a',
    stages: [{ stage: 'Build', ms: 100, tokens: 50, loops: 1, rework: 0, flags: 2 }],
    total: { ms: 100, tokens: 50, loops: 1, flags: 2 },
  }
  const b: RunSummary = {
    run_id: 'b',
    stages: [
      { stage: 'Build', ms: 150, tokens: 40, loops: 0, rework: 0, flags: 1 },
      { stage: 'Review', ms: 30, tokens: 5, loops: 2, rework: 1, flags: 3 },
    ],
    total: { ms: 180, tokens: 45, loops: 2, flags: 4 },
  }
  const deltas = RunComparison.compare(a, b)
  expect(deltas.map((d) => d.stage)).toEqual(['Build', 'Review'])
  expect(deltas[0].msDelta).toBe(50)
  expect(deltas[0].tokensDelta).toBe(-10)
  expect(deltas[0].loopsDelta).toBe(-1)
  expect(deltas[1].a).toBe(null)
  expect(deltas[1].b).toEqual(b.stages[1])
  expect(deltas[1].msDelta).toBe(30)
  expect(deltas[1].tokensDelta).toBe(5)
  expect(deltas[1].loopsDelta).toBe(2)
})

test('compare: a run with itself gives all deltas 0', () => {
  const s = RunComparison.summarize(twenty, 'r1', input)
  const deltas = RunComparison.compare(s, s)
  expect(deltas.length).toBe(s.stages.length)
  for (const d of deltas) {
    expect(d.msDelta).toBe(0)
    expect(d.tokensDelta).toBe(0)
    expect(d.loopsDelta).toBe(0)
  }
})

test('compare against an empty summary (one run only) gives deltas equal to b', () => {
  const b = RunComparison.summarize(twenty, 'r1', input)
  const empty = RunComparison.summarize([], 'none', input)
  const deltas = RunComparison.compare(empty, b)
  expect(deltas.map((d) => d.msDelta)).toEqual(b.stages.map((s) => s.ms))
  expect(deltas.map((d) => d.tokensDelta)).toEqual(b.stages.map((s) => s.tokens))
  expect(deltas.map((d) => d.loopsDelta)).toEqual(b.stages.map((s) => s.loops))
  expect(deltas[0].a).toBe(null)
})
