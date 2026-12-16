import { expect, test } from 'claude-code/testing'

import { ActivityMapper } from '../activity-map'
import { DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { FlowGraph } from './flow-graph'
import { TraceBuilder } from './trace-builder'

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
  raw_tool: 'Edit',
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

const build = (events: ProcessEvent[]): ReturnType<FlowGraph['build']> =>
  new FlowGraph(new ActivityMapper(DEFAULT_CONFIG.mapping), DEFAULT_CONFIG).build(TraceBuilder.build(events, 'task'), 'group')

test('intentEvents holds each distinct non-empty intent once, with the id of its most recent event, most recent first', () => {
  const graph = build([
    ev({ id: 'a', ts: 1000, intent: 'fix' }),
    ev({ id: 'b', ts: 2000, intent: 'fix' }),
    ev({ id: 'c', ts: 3000, intent: '' }),
    ev({ id: 'd', ts: 4000, intent: 'test' }),
  ])
  expect(graph.nodes[0].intentEvents).toEqual([
    { id: 'd', intent: 'test' },
    { id: 'b', intent: 'fix' },
  ])
})

test('intentEvents keeps the intents list as the same strings in the same order', () => {
  const graph = build([
    ev({ id: 'a', ts: 1000, intent: 'fix' }),
    ev({ id: 'b', ts: 2000, intent: 'fix' }),
    ev({ id: 'd', ts: 4000, intent: 'test' }),
  ])
  expect(graph.nodes[0].intents).toEqual(['test', 'fix'])
  expect(graph.nodes[0].intentEvents.map((x) => x.intent)).toEqual(graph.nodes[0].intents)
})

test('intentEvents is empty when no event has an intent', () => {
  const graph = build([ev({ id: 'a', ts: 1000 }), ev({ id: 'b', ts: 2000 })])
  expect(graph.nodes[0].intentEvents).toEqual([])
})

test('intentEvents is capped at 50 entries, keeping the most recent', () => {
  const events = Array.from({ length: 60 }, (_, i) => ev({ id: `e${i}`, ts: i * 1000, intent: `intent ${i}` }))
  const list = build(events).nodes[0].intentEvents
  expect(list.length).toBe(50)
  expect(list[0]).toEqual({ id: 'e59', intent: 'intent 59' })
  expect(list[49]).toEqual({ id: 'e10', intent: 'intent 10' })
})
