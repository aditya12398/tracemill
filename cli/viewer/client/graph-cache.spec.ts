import { describe, expect, test } from 'bun:test'

import { GraphView, type ViewerData } from './graph-view'
import { ViewState } from './state'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

/** flat layout: the geometry these tests pin (folded is the default) */
function flatState(): ViewState {
  return Object.assign(new ViewState(), { layout: 'flat' as const })
}

const TOOLS = ['Read', 'Edit', 'Bash', 'Grep']

function events(n: number): ProcessEvent[] {
  return Array.from({ length: n }, (_, i) => ({
    v: 1, id: `s:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: i < n / 2 ? 'r1' : 'r2', session_id: 's0',
    task_id: `T-${Math.floor(i / 10)}`, case: 'c', stage: 'Specs', event_type: 'tool_call', raw_tool: TOOLS[i % TOOLS.length]!,
    command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '', outcome: { status: i % 7 === 0 ? 'fail' : 'ok' },
    tokens: { input: 10, output: 20, cache_read: 0, cache_write: 0 }, duration_ms: 1000, commit_sha: '', source: 'live', approximate: false,
  }) as ProcessEvent)
}

describe('graph model cache', () => {
  const list = events(300)
  const data: ViewerData = { events: list, config: DEFAULT_CONFIG }

  test('a redraw with the same events, run and scope reuses the flag and variant maps', () => {
    const state = flatState()
    const first = GraphView.model(state, data)
    const again = GraphView.model(state, data)
    expect(again.flagsOf).toBe(first.flagsOf)
    expect(again.variantsOf).toBe(first.variantsOf)
  })

  test('selecting a node does not recompute the analysis', () => {
    const state = flatState()
    const first = GraphView.model(state, data)
    state.selected = first.graph.nodes[0]!.id
    expect(GraphView.model(state, data).flagsOf).toBe(first.flagsOf)
  })

  test('a different run is a different analysis', () => {
    const first = GraphView.model(flatState(), data)
    const state = flatState()
    state.run = 'r1'
    expect(GraphView.model(state, data).flagsOf).not.toBe(first.flagsOf)
  })

  test('a different events array is not served from the cache', () => {
    const state = flatState()
    const first = GraphView.model(state, data)
    expect(GraphView.model(state, { events: [...list], config: DEFAULT_CONFIG }).flagsOf).not.toBe(first.flagsOf)
  })

  test('event numbers and activity members are only built once a node is selected', () => {
    const model = GraphView.model(flatState(), data)
    expect(model.members.size).toBe(0)
    expect(model.numbers.size).toBe(0)
  })
})
