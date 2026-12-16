import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView, type ViewModel, type ViewerData } from './graph-view'
import { type PanelExtra, type PanelTab, SidePanel } from './side-panel'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

// these tests are about counting and drawing loops, so any repeat counts; loop-rule.spec.ts covers what qualifies
const ANY_REPEAT = { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, loopFailures: 0 } }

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
  return { events, config: ANY_REPEAT }
}

/** two tests of the Run tests group (pytest and jest), one failing */
const runTests: ProcessEvent[] = [
  ev('T-1', 1000, { raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } }),
  ev('T-2', 1000, { raw_tool: 'Bash', command_head: 'jest' }),
]

/** the side panel as the shell draws it for the selected node, with the extras the shell passes */
function panel(state: ViewState, events: ProcessEvent[], tab: PanelTab = 'node'): { into: FakeNode; model: ViewModel } {
  const model = GraphView.model(state, data(events))
  const into = new FakeDocument(['app']).createElement('div')
  const node = model.graph.nodes.find((n) => n.id === state.selected) ?? null
  const extra: PanelExtra = {
    tab,
    variants: node === null ? [] : model.variantsOf.get(node.id) ?? [],
    flags: node === null ? [] : model.flagsOf.get(node.id) ?? [],
    numbers: model.numbers,
  }
  new SidePanel(() => {}).render(into as unknown as HTMLElement, node, model.graph, model.variants, node === null ? [] : model.members.get(node.group) ?? [], false, extra)
  return { into: into as unknown as FakeNode, model }
}

function text(into: FakeNode, cls: string): string[] {
  return all(into, (n) => n.attributes.class === cls).map((n) => n.textContent)
}

describe('abbreviated numbers', () => {
  test('thousands and millions are shortened, small numbers are shown as they are', () => {
    expect(GraphView.abbrev(950)).toBe('950')
    expect(GraphView.abbrev(38000)).toBe('38k')
    expect(GraphView.abbrev(2900000)).toBe('2.9M')
    expect(GraphView.abbrev(999999)).toBe('1.0M')
  })
})

describe('side panel tokens out', () => {
  test('the first row ends with the tokens out caption and shows the output tokens abbreviated', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const events = runTests.map((e) => ({ ...e, tokens: { input: 1, output: 19000, cache_read: 0, cache_write: 0 } }))
    const { into } = panel(state, events)
    expect(text(into, 'caption').slice(0, 4)).toEqual(['Traces', 'Events', 'Avg duration', 'Tokens out'])
    const captions = all(into, (n) => n.attributes.class === 'row' && n.children[0]?.textContent === 'Tokens out')
    expect(captions[0].children[1].textContent).toBe('38k')
  })
})

describe('side panel subline', () => {
  test('lists at most four step names that are words, then the count of the rest', () => {
    const steps = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'bad name!', '2fast']
    const events = steps.map((s, i) => ev('T-1', 1000 + i, { raw_tool: 'Bash', command_head: s.replace(/[^A-Za-z0-9]/g, '') || 'x', id: `s${i}` }))
    const state = new ViewState()
    const model = GraphView.model(state, data(events))
    const node = model.graph.nodes[0]
    const into = new FakeDocument(['app']).createElement('div')
    new SidePanel(() => {}).render(into as unknown as HTMLElement, node, model.graph, model.variants, ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'bad name!', '2fast'], false, {})
    expect(text(into as unknown as FakeNode, 'subline')[0]).toBe('activity group · Alpha · Beta · Gamma · Delta +1 more')
  })

  test('a short list has no more count', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const { into } = panel(state, runTests)
    expect(text(into, 'subline')[0]).toBe('activity group · jest · pytest')
  })
})

describe('side panel tabs', () => {
  test('the strip shows Node, Variants and Flags, with Node active by default', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const { into } = panel(state, runTests)
    expect(all(into, (n) => /^panel-tab( active)?$/.test(n.attributes.class ?? '')).map((n) => n.textContent)).toEqual(['Node', 'Variants', 'Flags'])
    expect(all(into, (n) => n.attributes.class === 'panel-tab active').map((n) => n.textContent)).toEqual(['Node'])
  })

  test('the variants tab lists the variants through the node with count and mean duration', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const { into } = panel(state, runTests, 'variants')
    const rows = all(into, (n) => n.attributes.class === 'variant')
    expect(rows.length).toBe(1)
    expect(rows[0].textContent).toContain('Run tests')
    expect(rows[0].textContent).toContain('2')
    expect(all(into, (n) => n.attributes.class === 'stats').length).toBe(0)
  })

  test('the variants tab with no node selected says so', () => {
    const state = new ViewState()
    const { into } = panel(state, runTests, 'variants')
    expect(text(into, 'empty')).toEqual(['Select a node to see its variants.'])
  })

  test('the flags tab lists the node flags with the kind in sentence case, the summary and event links', () => {
    const loop = DEFAULT_CONFIG.thresholds.loopCount
    const events = Array.from({ length: loop }, (_, i) => ev('T-1', i * 1000, { id: `l${i}`, raw_tool: 'Read' }))
    const state = new ViewState()
    const model = GraphView.model(state, data(events))
    state.set({ selected: model.graph.nodes[0].id })
    const { into } = panel(state, events, 'flags')
    const rows = all(into, (n) => n.attributes.class === 'flag')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0].textContent).toContain('Loop')
    const link = all(into, (n) => n.nodeName === 'a' && n.textContent === 'event 1')[0]
    expect(link.attributes.href).toBe('#event/l0')
  })

  test('the flags tab of a node without flags says None', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const { into } = panel(state, runTests, 'flags')
    expect(text(into, 'empty')).toEqual(['None'])
  })
})

describe('side panel open events', () => {
  test('the primary button names the event count and links to the node events route', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const { into } = panel(state, runTests)
    const button = all(into, (n) => n.attributes.class === 'primary')[0]
    expect(button.textContent).toBe('Open the 2 events')
    expect(button.attributes.href).toBe('#events/Run%20tests')
  })
})
