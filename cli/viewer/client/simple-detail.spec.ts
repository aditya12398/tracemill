import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView, type ViewerData } from './graph-view'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

/** flat layout: the geometry these tests pin (folded is the default) */
function flatState(): ViewState {
  return Object.assign(new ViewState(), { layout: 'flat' as const })
}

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

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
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

function data(events: ProcessEvent[]): ViewerData {
  return { events, config: DEFAULT_CONFIG }
}

function render(events: ProcessEvent[]): FakeNode {
  const into = new FakeDocument(['app']).createElement('div')
  new GraphView(flatState(), data(events)).render(into as unknown as HTMLElement)
  return into
}

/** absolute box of a node group: its translate() plus the 150 x 44 rect */
function box(into: FakeNode, id: string): { x: number; y: number; w: number; h: number } {
  const group = all(into, (n) => n.attributes['data-node'] === id)[0]
  const [x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(group.attributes.transform)!.slice(1).map(Number)
  return { x, y, w: 150, h: 44 }
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function fill(into: FakeNode, id: string): { fill: string; stroke: string } {
  const rect = all(all(into, (n) => n.attributes['data-node'] === id)[0], (n) => n.attributes.class === 'node-box')[0]
  return { fill: rect.attributes.fill, stroke: rect.attributes.stroke }
}

/** ten events of step A, one failing per `failing` count, each in its own trace */
function tenA(failing: number): ProcessEvent[] {
  return Array.from({ length: 10 }, (_, i) => ev(`T${i}`, 1000, { raw_tool: 'A', outcome: { status: i < failing ? 'fail' : 'ok' } }))
}

describe('problem colour follows the failure rate', () => {
  test('a node with 10% failed events is red', () => {
    const into = render(tenA(1))
    expect(fill(into, 'A')).toEqual({ fill: '#f3dad0', stroke: '#c8432b' })
  })

  test('a node with under 10% failed events is not red', () => {
    const events = [
      ...Array.from({ length: 10 }, (_, i) => ev(`T${i}`, 1000, { raw_tool: 'A' })),
      ev('T99', 1000, { raw_tool: 'A', outcome: { status: 'fail' } }),
    ]
    const into = render(events)
    expect(fill(into, 'A')).toEqual({ fill: '#efe7d5', stroke: '#cdbfa3' })
  })

  test('loops alone never colour a node', () => {
    const events = [ev('T1', 1000, { raw_tool: 'A' }), ev('T1', 2000, { raw_tool: 'A' }), ev('T1', 3000, { raw_tool: 'A' }), ev('T1', 4000, { raw_tool: 'A' })]
    const into = render(events)
    expect(fill(into, 'A')).toEqual({ fill: '#efe7d5', stroke: '#cdbfa3' })
  })
})

/** a nine-step chain A1..A9 on every trace, so the spine is 9 nodes */
function chainEvents(steps: number, traces = 20): ProcessEvent[] {
  const out: ProcessEvent[] = []
  for (let t = 0; t < traces; t++) {
    for (let s = 1; s <= steps; s++) out.push(ev(`C${t}`, s * 1000, { raw_tool: `S${s}` }))
  }
  return out
}

describe('simple edges', () => {
  test('straight lines only, and at most four side-branch edges', () => {
    const branches: ProcessEvent[] = []
    for (let k = 1; k <= 5; k++) {
      for (let r = 0; r < k; r++) branches.push(ev(`B${k}-${r}`, 1000, { raw_tool: 'S1' }), ev(`B${k}-${r}`, 2000, { raw_tool: `X${k}` }))
    }
    const into = render([...chainEvents(4), ...branches])
    const edges = all(into, (n) => n.attributes.class === 'edge')
    expect(edges.length).toBe(3 + 4)
    for (const e of edges) expect(e.attributes.d).not.toContain('C')
  })

  test('self-loops under 3 are hidden, 3 or more are drawn once with their count', () => {
    const two = render([ev('T1', 1000, { raw_tool: 'A' }), ev('T1', 2000, { raw_tool: 'A' }), ev('T1', 3000, { raw_tool: 'A' })])
    expect(all(two, (n) => n.attributes.class === 'edge-count' && n.textContent === '↻ 2').length).toBe(0)
    const three = render([ev('T1', 1000, { raw_tool: 'A' }), ev('T1', 2000, { raw_tool: 'A' }), ev('T1', 3000, { raw_tool: 'A' }), ev('T1', 4000, { raw_tool: 'A' })])
    expect(all(three, (n) => n.attributes.class === 'edge-count' && n.textContent === '↻ 3').length).toBe(1)
  })

  test('no edge label plate overlaps a node box', () => {
    const branches: ProcessEvent[] = [ev('B1', 1000, { raw_tool: 'S1' }), ev('B1', 2000, { raw_tool: 'X1' })]
    const into = render([...chainEvents(4), ...branches])
    const nodes = all(into, (n) => n.attributes['data-node'] !== undefined).map((n) => n.attributes['data-node'])
    for (const plate of all(into, (n) => n.attributes.class === 'plate')) {
      const r = { x: Number(plate.attributes.x), y: Number(plate.attributes.y), w: Number(plate.attributes.width), h: Number(plate.attributes.height) }
      for (const id of nodes) expect(overlaps(r, { ...box(into, id) })).toBe(false)
    }
  })
})

describe('simple spine fits the viewport', () => {
  test('the graph svg scales to its pane (100% with a viewBox) and the legend is a pinned bar after it', () => {
    const into = render(chainEvents(9))
    const svg = all(into, (n) => n.attributes.class === 'graph-svg')[0]
    expect(svg.attributes.width).toBe('100%')
    expect(svg.attributes.height).toBe('100%')
    expect(svg.attributes.viewBox).toMatch(/^0 0 \d+ \d+$/)
    const bar = all(into, (n) => n.attributes.class === 'legend-bar')[0]
    expect(bar).toBeDefined()
    expect(all(bar, (n) => n.attributes.class === 'legend-text').length).toBeGreaterThan(0)
  })
})
