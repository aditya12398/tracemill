import { describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { FlowGraph, type Graph, type GraphNode } from '../../../hooks/process/analysis/flow-graph'
import type { Flag } from '../../../hooks/process/analysis/flags'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

function ev(task: string, ts: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1,
    id: `e:${ts}:${task}`,
    ts,
    run_id: 'r1',
    session_id: 's1',
    task_id: task,
    case: 'c',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 1, output: 2, cache_read: 0, cache_write: 3 },
    duration_ms: 0,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...over,
  }
}

function flag(kind: Flag['kind'], evidence: string[]): Flag {
  return { id: `${kind}:T-1`, kind, trace_id: 'T-1', label: `${kind} label`, evidence, at: 1000, measure: 1, unit: 'count' }
}

function build(events: ProcessEvent[], flags: Flag[] = []): Graph {
  const mapper = new ActivityMapper(DEFAULT_CONFIG.mapping)
  return new FlowGraph(mapper, DEFAULT_CONFIG).build(TraceBuilder.build(events, 'task'), 'group', new Set(), false, flags)
}

function only(graph: Graph): GraphNode {
  expect(graph.nodes.length).toBe(1)
  return graph.nodes[0]
}

describe('tokens out', () => {
  test('a node sums the output tokens of its events only', () => {
    const graph = build([ev('T-1', 1000, { tokens: { input: 100, output: 7, cache_read: 0, cache_write: 50 } }), ev('T-1', 2000, { tokens: { input: 9, output: 5, cache_read: 0, cache_write: 0 } })])
    expect(only(graph).tokensOut).toBe(12)
    expect(only(graph).tokens).toBe(100 + 7 + 50 + 9 + 5)
  })

  test('the collapsed node of Simple detail sums its hidden nodes tokens out', () => {
    const events: ProcessEvent[] = []
    for (let k = 0; k < 11; k++) events.push(ev(`T-${k}`, 1000, { raw_tool: `Tool${k}`, tokens: { input: 0, output: 10, cache_read: 0, cache_write: 0 } }))
    const graph = GraphView.simple(build(events))
    const other = graph.nodes.find((n) => n.id === 'other')!
    expect(other.tokensOut).toBe(10 * (11 - 9))
  })
})

describe('node flags', () => {
  test('a flag marks the node of its evidence event with its kind', () => {
    const events = [ev('T-1', 1000, { id: 'a' }), ev('T-1', 2000, { id: 'b', raw_tool: 'Bash', command_head: 'pytest' })]
    const graph = build(events, [flag('high_cost', ['a'])])
    expect(graph.nodes.filter((n) => n.flagged.includes('high_cost')).length).toBe(1)
    expect(graph.nodes.flatMap((n) => n.flagged)).toEqual(['high_cost'])
  })

  test('a node lists each kind once, however many of its events are evidence', () => {
    const events = [ev('T-1', 1000, { id: 'a' }), ev('T-1', 2000, { id: 'b' })]
    const graph = build(events, [flag('rework', ['a', 'b']), flag('rework', ['b'])])
    expect(only(graph).flagged).toEqual(['rework'])
  })

  test('evidence that matches no event of the graph marks nothing', () => {
    const graph = build([ev('T-1', 1000, { id: 'a' })], [flag('deviation', ['zzz'])])
    expect(only(graph).flagged).toEqual([])
  })

  test('nodes with no flag have an empty list', () => {
    expect(only(build([ev('T-1', 1000)])).flagged).toEqual([])
  })

  test('the collapsed node of Simple detail carries the kinds of the nodes it hides', () => {
    const events: ProcessEvent[] = []
    for (let k = 0; k < 11; k++) events.push(ev(`T-${k}`, 1000, { id: `x${k}`, raw_tool: `Tool${k}` }))
    const graph = GraphView.simple(build(events, [flag('deviation', events.map((e) => e.id))]))
    expect(graph.nodes.find((n) => n.id === 'other')!.flagged).toEqual(['deviation'])
  })
})
