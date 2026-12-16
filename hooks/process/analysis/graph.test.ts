import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { MappingRule } from '../config'
import type { ProcessEvent } from '../event'
import { EventFilter } from './event-filter'
import { FlowGraph } from './flow-graph'
import type { Graph, GraphEdge, GraphNode } from './flow-graph'
import { TraceBuilder } from './trace-builder'
import type { Trace } from './trace-builder'
import { Variants } from './variants'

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

const letterTrace = (id: string, steps: [string, number][]): Trace => ({
  id,
  level: 'run',
  events: steps.map(([name, ts], i) => ev({ id: `${id}:${i}`, ts, raw_tool: name })),
})

const mapper = new ActivityMapper([])
const graph = new FlowGraph(mapper, ANY_REPEAT)
const edge = (g: Graph, from: string, to: string): GraphEdge | undefined => g.edges.find((e) => e.from === from && e.to === to)
const node = (g: Graph, id: string): GraphNode | undefined => g.nodes.find((n) => n.id === id)

const t1 = letterTrace('t1', [['A', 0], ['B', 1000], ['C', 3000]])
const t2 = letterTrace('t2', [['A', 0], ['B', 2000], ['B', 3000], ['B', 4000], ['C', 6000]])
const t3 = letterTrace('t3', [['A', 0], ['C', 5000]])

test('edges carry count and mean gap between consecutive events', () => {
  const g = graph.build([t1, t2, t3], 'group')
  expect(g.traceCount).toBe(3)
  expect(g.edges.length).toBe(4)
  expect(edge(g, 'A', 'B')?.count).toBe(2)
  expect(edge(g, 'A', 'B')?.meanMs).toBe(1500)
  expect(edge(g, 'B', 'B')?.count).toBe(2)
  expect(edge(g, 'B', 'B')?.meanMs).toBe(1000)
  expect(edge(g, 'B', 'C')?.count).toBe(2)
  expect(edge(g, 'B', 'C')?.meanMs).toBe(2000)
  expect(edge(g, 'A', 'C')?.count).toBe(1)
  expect(edge(g, 'A', 'C')?.meanMs).toBe(5000)
})

test('node B counts its events, distinct traces and loops', () => {
  const g = graph.build([t1, t2, t3], 'group')
  expect(node(g, 'B')?.count).toBe(4)
  expect(node(g, 'B')?.traces).toBe(2)
  expect(node(g, 'B')?.loops).toBe(1)
  expect(node(g, 'A')?.loops).toBe(0)
})

test('variants are the distinct sequences, sorted by count then path length', () => {
  const v = Variants.of([t1, t2, t3], mapper, 'group')
  expect(JSON.stringify(v.map((x) => x.path))).toBe(JSON.stringify([['A', 'C'], ['A', 'B', 'C'], ['A', 'B', 'B', 'B', 'C']]))
  expect(v.every((x) => x.count === 1)).toBe(true)
  expect(JSON.stringify(v[0].traceIds)).toBe(JSON.stringify(['t3']))
})

test('variants keep consecutive duplicates and group identical sequences', () => {
  const t4 = letterTrace('t4', [['A', 0], ['B', 1000], ['C', 3000]])
  const v = Variants.of([t1, t4], mapper, 'group')
  expect(v.length).toBe(1)
  expect(v[0].count).toBe(2)
  expect(JSON.stringify(v[0].traceIds)).toBe(JSON.stringify(['t1', 't4']))
})

test('variant meanMs is the mean trace duration', () => {
  const v = Variants.of([t1, t3], mapper, 'group')
  const ac = v.find((x) => JSON.stringify(x.path) === JSON.stringify(['A', 'C']))
  const abc = v.find((x) => JSON.stringify(x.path) === JSON.stringify(['A', 'B', 'C']))
  expect(ac?.meanMs).toBe(5000)
  expect(abc?.meanMs).toBe(3000)
})

test('loops lists activities at or above minCount within one trace', () => {
  expect(JSON.stringify(Variants.loops(t2, mapper, 3))).toBe(JSON.stringify([{ activity: 'B', count: 3 }]))
  expect(JSON.stringify(Variants.loops(t1, mapper, 3))).toBe(JSON.stringify([]))
})

test('an expanded group is shown at step detail, others stay grouped', () => {
  const rules: MappingRule[] = [
    { tool: 'Bash', head: 'pytest', group: 'Run tests', step: 'pytest' },
    { tool: 'Bash', head: 'vitest', group: 'Run tests', step: 'vitest' },
    { tool: 'Edit', group: 'Edit code', step: 'source file' },
  ]
  const g0 = new FlowGraph(new ActivityMapper(rules), ANY_REPEAT)
  const tr: Trace = {
    id: 'x',
    level: 'run',
    events: [
      ev({ id: 'a', ts: 0, raw_tool: 'Edit' }),
      ev({ id: 'b', ts: 1000, raw_tool: 'Bash', command_head: 'pytest' }),
      ev({ id: 'c', ts: 2000, raw_tool: 'Bash', command_head: 'vitest' }),
    ],
  }
  const grouped = g0.build([tr], 'group')
  expect(JSON.stringify(grouped.nodes.map((n) => n.id).sort())).toBe(JSON.stringify(['Edit code', 'Run tests']))
  const expanded = g0.build([tr], 'group', new Set(['Run tests']))
  expect(JSON.stringify(expanded.nodes.map((n) => n.id).sort())).toBe(JSON.stringify(['Edit code', 'Run tests/pytest', 'Run tests/vitest']))
  expect(edge(expanded, 'Run tests/pytest', 'Run tests/vitest')?.count).toBe(1)
})

test('step detail shows every group at step level', () => {
  const rules: MappingRule[] = [{ tool: 'Bash', head: 'pytest', group: 'Run tests', step: 'pytest' }]
  const g = new FlowGraph(new ActivityMapper(rules), ANY_REPEAT).build(
    [{ id: 'x', level: 'run', events: [ev({ id: 'a', raw_tool: 'Bash', command_head: 'pytest' })] }],
    'step',
  )
  expect(JSON.stringify(g.nodes.map((n) => n.id))).toBe(JSON.stringify(['Run tests/pytest']))
})

test('splitByStage doubles a node that occurs in two stages', () => {
  const tr: Trace = {
    id: 'x',
    level: 'run',
    events: [
      ev({ id: 'a', ts: 0, raw_tool: 'B', stage: 'Build' }),
      ev({ id: 'b', ts: 1000, raw_tool: 'B', stage: 'Test' }),
    ],
  }
  const plain = graph.build([tr], 'group')
  expect(plain.nodes.length).toBe(1)
  expect(node(plain, 'B')?.count).toBe(2)
  const split = graph.build([tr], 'group', new Set(), true)
  expect(JSON.stringify(split.nodes.map((n) => n.id).sort())).toBe(JSON.stringify(['B · Build', 'B · Test']))
  expect(split.nodes.every((n) => n.label.includes('·'))).toBe(true)
})

test('empty input gives an empty graph', () => {
  const g = graph.build([], 'group')
  expect(g.nodes.length).toBe(0)
  expect(g.edges.length).toBe(0)
  expect(g.traceCount).toBe(0)
})

test('a single-event trace gives a node and no edge', () => {
  const g = graph.build([letterTrace('x', [['A', 0]])], 'group')
  expect(node(g, 'A')?.count).toBe(1)
  expect(g.edges.length).toBe(0)
})

test('node meanMs skips unknown zero-duration events and sums tokens without cache reads', () => {
  const tr: Trace = {
    id: 'x',
    level: 'run',
    events: [
      ev({ id: 'a', ts: 0, raw_tool: 'A', duration_ms: 100, outcome: { status: 'ok' }, tokens: { input: 10, output: 5, cache_read: 100, cache_write: 2 } }),
      ev({ id: 'b', ts: 1000, raw_tool: 'A', duration_ms: 0, outcome: { status: 'unknown' } }),
      ev({ id: 'c', ts: 2000, raw_tool: 'A', duration_ms: 300, outcome: { status: 'fail' } }),
    ],
  }
  const a = node(graph.build([tr], 'group'), 'A')
  expect(a?.meanMs).toBe(200)
  expect(a?.failed).toBe(1)
  expect(a?.tokens).toBe(17)
})

test('intents are distinct, non-empty and most recent first', () => {
  const tr: Trace = {
    id: 'x',
    level: 'run',
    events: [
      ev({ id: 'a', ts: 1, raw_tool: 'A', intent: 'x' }),
      ev({ id: 'b', ts: 2, raw_tool: 'A', intent: 'y' }),
      ev({ id: 'c', ts: 3, raw_tool: 'A', intent: 'x' }),
      ev({ id: 'd', ts: 4, raw_tool: 'A', intent: '' }),
    ],
  }
  expect(JSON.stringify(node(graph.build([tr], 'group'), 'A')?.intents)).toBe(JSON.stringify(['x', 'y']))
})

test('idle waits count gaps over the threshold before an event', () => {
  const tr = letterTrace('x', [['B', 0], ['C', 599000], ['D', 1200000]])
  const g = graph.build([tr], 'group')
  expect(node(g, 'C')?.idleWaits).toBe(0)
  expect(node(g, 'D')?.idleWaits).toBe(1)
  const ten01 = letterTrace('y', [['B', 0], ['C', 601000]])
  expect(node(graph.build([ten01], 'group'), 'C')?.idleWaits).toBe(1)
})

test('session_* events are skipped and model_turn counts as Think', () => {
  const tr: Trace = {
    id: 'x',
    level: 'run',
    events: [
      ev({ id: 'a', ts: 0, event_type: 'session_start' }),
      ev({ id: 'b', ts: 1000, event_type: 'model_turn' }),
      ev({ id: 'c', ts: 2000, event_type: 'session_end' }),
    ],
  }
  const g = graph.build([tr], 'group')
  expect(JSON.stringify(g.nodes.map((n) => n.id))).toBe(JSON.stringify(['Think']))
  expect(g.edges.length).toBe(0)
})

test('TraceBuilder session level gives one trace per session', () => {
  const events = [ev({ id: 'a', session_id: 's1', ts: 0 }), ev({ id: 'b', session_id: 's2', ts: 10 })]
  const traces = TraceBuilder.build(events, 'session')
  expect(traces.length).toBe(2)
  expect(traces.every((t) => t.level === 'session')).toBe(true)
})

test('TraceBuilder run level gives one trace per run', () => {
  const events = [ev({ id: 'a', session_id: 's1', ts: 0 }), ev({ id: 'b', session_id: 's2', ts: 10 })]
  expect(TraceBuilder.build(events, 'run').length).toBe(1)
})

test('TraceBuilder task level ids are session/task', () => {
  const events = [ev({ id: 'a', session_id: 's', task_id: 'T-1', ts: 0 })]
  expect(JSON.stringify(TraceBuilder.build(events, 'task').map((t) => t.id))).toBe(JSON.stringify(['s/T-1']))
})

test('TraceBuilder merges overlapping sessions of a run and sorts by ts', () => {
  const events = [
    ev({ id: 'a', session_id: 's1', ts: 0 }),
    ev({ id: 'b', session_id: 's1', ts: 1000 }),
    ev({ id: 'c', session_id: 's2', ts: 500 }),
    ev({ id: 'd', session_id: 's2', ts: 1500 }),
  ]
  const merged = TraceBuilder.build(events, 'session', true)
  expect(merged.length).toBe(1)
  expect(JSON.stringify(merged[0].events.map((e) => e.ts))).toBe(JSON.stringify([0, 500, 1000, 1500]))
  expect(TraceBuilder.build(events, 'session', false).length).toBe(2)
})

test('TraceBuilder keeps non-overlapping sessions separate when merging', () => {
  const events = [
    ev({ id: 'a', session_id: 's1', ts: 0 }),
    ev({ id: 'b', session_id: 's1', ts: 1000 }),
    ev({ id: 'c', session_id: 's2', ts: 5000 }),
    ev({ id: 'd', session_id: 's2', ts: 6000 }),
  ]
  expect(TraceBuilder.build(events, 'session', true).length).toBe(2)
})

test('TraceBuilder agent_run level gives one trace per agent with its spawn, inner and return events', () => {
  const agentEvents = (agent: string, ts: number): ProcessEvent[] => [
    ev({ id: `${agent}-spawn`, ts, event_type: 'agent_spawn', agent_id: agent }),
    ev({ id: `${agent}-inner`, ts: ts + 1, actor: { kind: 'agent', agent_id: agent, agent_type: 'implementer' } }),
    ev({ id: `${agent}-return`, ts: ts + 2, event_type: 'agent_return', agent_id: agent }),
  ]
  const events = [
    ev({ id: 'main', ts: 0 }),
    ...agentEvents('a1', 100),
    ...agentEvents('a2', 200),
    ...agentEvents('a3', 300),
  ]
  const traces = TraceBuilder.build(events, 'agent_run')
  expect(traces.length).toBe(3)
  const withIds = traces.map((t) => t.events.map((e) => e.id).sort())
  expect(JSON.stringify(withIds.sort())).toBe(JSON.stringify([
    ['a1-inner', 'a1-return', 'a1-spawn'],
    ['a2-inner', 'a2-return', 'a2-spawn'],
    ['a3-inner', 'a3-return', 'a3-spawn'],
  ]))
})

const filterEvents = [
  ev({ id: 'a', stage: 'Build', outcome: { status: 'ok' } }),
  ev({ id: 'b', stage: 'Test', outcome: { status: 'fail' } }),
  ev({ id: 'c', stage: 'Test', actor: { kind: 'agent', agent_type: 'implementer' }, outcome: { status: 'ok' } }),
]
const ids = (list: ProcessEvent[]) => JSON.stringify(list.map((e) => e.id))

test('EventFilter by stage', () => {
  expect(ids(EventFilter.apply(filterEvents, { stages: ['Test'] }))).toBe(JSON.stringify(['b', 'c']))
})

test('EventFilter by actor', () => {
  expect(ids(EventFilter.apply(filterEvents, { actors: ['implementer'] }))).toBe(JSON.stringify(['c']))
  expect(ids(EventFilter.apply(filterEvents, { actors: ['main'] }))).toBe(JSON.stringify(['a', 'b']))
})

test('EventFilter by outcome', () => {
  expect(ids(EventFilter.apply(filterEvents, { outcomes: ['fail'] }))).toBe(JSON.stringify(['b']))
})

test('EventFilter with no lists keeps everything and combines lists with AND', () => {
  expect(EventFilter.apply(filterEvents, {}).length).toBe(3)
  expect(ids(EventFilter.apply(filterEvents, { stages: ['Test'], outcomes: ['ok'] }))).toBe(JSON.stringify(['c']))
})

test('EventFilter with no match returns an empty list', () => {
  expect(EventFilter.apply(filterEvents, { stages: ['Nope'] }).length).toBe(0)
})
