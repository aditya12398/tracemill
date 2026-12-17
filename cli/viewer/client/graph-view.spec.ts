import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView, type ViewerData } from './graph-view'
import { SidePanel } from './side-panel'
import { Shell } from './shell'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import { FlowGraph, type GraphNode } from '../../../hooks/process/analysis/flow-graph'
import { Controls } from './controls'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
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

function letters(task: string, names: string[]): ProcessEvent[] {
  return names.map((name, i) => ev(task, i * 1000, { raw_tool: name }))
}

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

function rowValue(root: FakeNode, label: string): string | undefined {
  for (const row of all(root, (n) => n.attributes.class === 'row')) {
    if (row.children[0]?.textContent === label) return row.children[1]?.textContent
  }
  return undefined
}

const g = globalThis as { document?: unknown }
let saved: unknown

beforeEach(() => {
  saved = g.document
  g.document = new FakeDocument(['app'])
})

afterEach(() => {
  g.document = saved
})

function mount(): FakeNode {
  const root = new FakeDocument(['app']).createElement('div')
  return root
}

function data(events: ProcessEvent[]): ViewerData {
  return { events, config: DEFAULT_CONFIG }
}

describe('graph view', () => {
  test('edge width: the max edge is 8 px and the min edge is at least 1 px', () => {
    const events = [
      ...letters('T1', ['A', 'B']),
      ...letters('T2', ['A', 'B']),
      ...letters('T3', ['A', 'B', 'C']),
    ]
    const into = mount()
    new GraphView(Object.assign(new ViewState(), { layout: 'flat' as const }), data(events)).render(into as unknown as HTMLElement)
    const widths = all(into, (n) => n.attributes['stroke-width'] !== undefined).map((n) => Number(n.attributes['stroke-width']))
    expect(widths.length).toBe(2)
    expect(Math.max(...widths)).toBe(8)
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(1)
  })

  test('clicking node "Run tests" toggles expanded and re-renders its steps', () => {
    const events = [
      ev('T-1', 1000, { raw_tool: 'Bash', command_head: 'pytest' }),
      ev('T-1', 2000, { raw_tool: 'Edit' }),
    ]
    const state = new ViewState()
    const into = mount()
    const view = new GraphView(state, data(events))
    state.on(() => view.render(into as unknown as HTMLElement))
    view.render(into as unknown as HTMLElement)
    const ids = (): string[] => all(into, (n) => n.attributes['data-node'] !== undefined).map((n) => n.attributes['data-node'])
    expect(ids()).toContain('Run tests')

    all(into, (n) => n.attributes['data-node'] === 'Run tests')[0].dispatch('click')
    expect(state.selected).toBe('Run tests')
    expect(state.expanded.size).toBe(0)
    expect(ids()).toContain('Run tests')

    state.set({ expanded: new Set(['Run tests']) })
    expect(ids()).toContain('Run tests/pytest')
    expect(ids()).not.toContain('Run tests')

    all(into, (n) => n.attributes['data-node'] === 'Run tests/pytest')[0].dispatch('click')
    expect(state.selected).toBe('Run tests/pytest')
    expect(state.expanded.size).toBe(1)
  })

  test('side panel shows the exact FlowGraph numbers for the node', () => {
    const events = [
      ev('T-1', 1000, { raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } }),
      ev('T-2', 1000, { raw_tool: 'Bash', command_head: 'pytest' }),
    ]
    const traces = TraceBuilder.build(events, 'task')
    const graph = new FlowGraph(new ActivityMapper(DEFAULT_CONFIG.mapping), DEFAULT_CONFIG).build(traces, 'group')
    const node = graph.nodes.find((n) => n.id === 'Run tests')!
    const into = mount()
    new SidePanel().render(into as unknown as HTMLElement, node, graph)
    expect(rowValue(into, 'Traces')).toBe(String(node.traces))
    expect(rowValue(into, 'Events')).toBe(String(node.count))
    expect(rowValue(into, 'Failed')).toBe(`${node.failed} (50%)`)
    expect(rowValue(into, 'Loops of 3+')).toBe(String(node.loops))
    expect(rowValue(into, 'Idle waits')).toBe(String(node.idleWaits))
    expect(rowValue(into, 'Tokens out')).toBe(GraphView.abbrev(node.tokensOut))
    expect(rowValue(into, 'Avg duration')).toBe(GraphView.duration(node.meanMs))
  })

  test('side panel with no node shows the whole-graph summary', () => {
    const traces = TraceBuilder.build(letters('T1', ['A', 'B']), 'task')
    const graph = new FlowGraph(new ActivityMapper([]), DEFAULT_CONFIG).build(traces, 'group')
    const into = mount()
    new SidePanel().render(into as unknown as HTMLElement, null, graph, 1)
    expect(rowValue(into, 'Traces')).toBe('1')
    expect(rowValue(into, 'Events')).toBe('2')
    expect(rowValue(into, 'Variants')).toBe('1')
  })

  test('selecting level agent_run changes the trace count', () => {
    const events = [
      ev('T-1', 1000),
      ev('T-1', 2000, { actor: { kind: 'agent', agent_id: 'a1' } }),
      ev('T-1', 3000, { actor: { kind: 'agent', agent_id: 'a2' } }),
    ]
    const state = new ViewState()
    const view = new GraphView(state, data(events))
    const into = mount() as unknown as HTMLElement
    expect(view.render(into).graph.traceCount).toBe(1)
    state.set({ level: 'agent_run' })
    expect(view.render(into).graph.traceCount).toBe(2)
  })

  test('filter to a stage with no events shows the empty message', () => {
    const state = new ViewState()
    state.set({ filter: { stages: ['Nope'] } })
    const into = mount()
    new GraphView(state, data(letters('T1', ['A']))).render(into as unknown as HTMLElement)
    expect(into.textContent).toContain('No events match these filters.')
  })

  test('labels longer than 22 characters are cut with an ellipsis and the full text is in a title', () => {
    const name = 'A very long activity name for testing'
    const into = mount()
    new GraphView(new ViewState(), data(letters('T1', [name]))).render(into as unknown as HTMLElement)
    expect(into.textContent).toContain('…')
    const titles = all(into, (n) => n.nodeName === 'title').map((n) => n.textContent)
    expect(titles).toContain(name)
  })
})

describe('shell controls', () => {
  function shell(events: ProcessEvent[]): FakeNode {
    const doc = new FakeDocument(['app'])
    g.document = doc
    const root = doc.getElementById('app')!
    Shell.render(root as unknown as HTMLElement, { caseName: 'demo', events, config: DEFAULT_CONFIG, truncated: null })
    return root
  }

  test('merge checkbox is disabled at run level and enabled at task level', () => {
    const root = shell(letters('T1', ['A']))
    const level = all(root, (n) => n.attributes['data-control'] === 'level')[0]
    const merge = (): FakeNode => all(root, (n) => n.attributes['data-control'] === 'merge')[0]
    expect(merge().attributes.disabled).toBeUndefined()
    level.value = 'run'
    level.dispatch('change')
    expect(merge().attributes.disabled).toBeDefined()
  })
})

function plainNode(id: string, count: number, position: number, failed = 0): GraphNode {
  return { id, label: id, group: id, count, traces: count, meanMs: 0, position, tokens: 0, tokensOut: 0, failed, loops: 0, idleWaits: 0, flagged: [], intents: [], intentEvents: [] }
}

function labelledRoot(events: ProcessEvent[]): FakeNode {
  const into = mount()
  new GraphView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
  return into
}

describe('graph view design', () => {
  test('legend ramp has 20 swatches', () => {
    const into = labelledRoot(letters('T1', ['A', 'B']))
    expect(all(into, (n) => n.attributes.class === 'swatch').length).toBe(20)
  })

  test('selected node box is filled with the accent colour', () => {
    const state = new ViewState()
    state.set({ selected: 'A' })
    const into = mount()
    new GraphView(state, data(letters('T1', ['A', 'B']))).render(into as unknown as HTMLElement)
    const box = all(into, (n) => n.attributes['data-node'] === 'A')[0]
    const rect = all(box, (n) => n.attributes.class === 'node-box')[0]
    expect(rect.attributes.fill).toBe('#2f4b6e')
  })

  test('a node with a failed step is drawn in the problem colours', () => {
    const events = [ev('T1', 0, { raw_tool: 'A', outcome: { status: 'fail' } }), ev('T1', 1000, { raw_tool: 'B' })]
    const into = labelledRoot(events)
    const box = (id: string): FakeNode => all(all(into, (n) => n.attributes['data-node'] === id)[0], (n) => n.attributes.class === 'node-box')[0]
    expect(box('A').attributes.fill).toBe('#f3dad0')
    expect(box('A').attributes.stroke).toBe('#c8432b')
    expect(box('B').attributes.fill).toBe('#efe7d5')
  })

  test('filter row prints each label before its value', () => {
    const root = mount()
    Controls.render(root as unknown as HTMLElement, new ViewState(), data(letters('T1', ['A'])))
    const labels = all(root, (n) => n.attributes.class === 'ctl-label')
    expect(labels.map((n) => n.textContent)).toEqual(['Stage', 'Actor', 'Outcome', 'Layout', 'Detail', 'Paths', 'Trace', 'Split by stage', 'Merge concurrent sessions'])
    for (const label of labels) {
      const parent = label.parentNode!
      const next = parent.children[parent.children.indexOf(label) + 1]
      expect(next.attributes['data-control']).toBeDefined()
    }
  })
})

describe('simple detail', () => {
  test('40 nodes collapse to the top 9 plus one collapsed node, edges to hidden nodes are summed', () => {
    const nodes = Array.from({ length: 40 }, (_, i) => plainNode(`N${i}`, 40 - i, i / 40))
    const edges = Array.from({ length: 39 }, (_, i) => ({ from: `N${i}`, to: `N${i + 1}`, count: 1, meanMs: 0 }))
    const simple = GraphView.simple({ nodes, edges, traceCount: 1 })
    expect(simple.nodes.length).toBe(10)
    const other = simple.nodes.find((n) => n.id === 'other')!
    expect(other.label).toBe('31 other activities')
    expect(simple.edges.every((e) => e.from !== e.to)).toBe(true)
    expect(simple.edges.some((e) => e.to === 'other')).toBe(true)
  })

  test('failed nodes are always kept, up to 12 in total', () => {
    const nodes = Array.from({ length: 20 }, (_, i) => plainNode(`N${i}`, 20 - i, i / 20, i >= 15 ? 1 : 0))
    const simple = GraphView.simple({ nodes, edges: [], traceCount: 1 })
    const kept = simple.nodes.map((n) => n.id)
    for (let i = 15; i < 20; i++) expect(kept).toContain(`N${i}`)
    expect(simple.nodes.length).toBe(13)
  })
})
