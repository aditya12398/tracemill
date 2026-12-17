import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView, type ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { Shell } from './shell'
import { SidePanel } from './side-panel'
import { ViewState } from './state'
import { VariantsView } from './variants-view'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import { FlowGraph } from '../../../hooks/process/analysis/flow-graph'
import type { Proposal } from '../../../hooks/process/analysis/proposals'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import type { ProcessEvent } from '../../../hooks/process/event'

const DIM = '0.2'
const SELECTED_COLOUR = '#2F4B6E'
const COPY_FAILED = 'Copy failed. Select the command and copy it.'
const HOSTILE = `it's "x" $(y)`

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

function data(events: ProcessEvent[]): ViewerData {
  return { events, config: DEFAULT_CONFIG }
}

function mount(): FakeNode {
  return new FakeDocument(['app']).createElement('div')
}

const g = globalThis as { document?: unknown; navigator?: unknown }
let saved: { document?: unknown; navigator?: unknown } = {}

beforeEach(() => {
  saved = { document: g.document, navigator: g.navigator }
  g.document = new FakeDocument(['app'])
})

afterEach(() => {
  g.document = saved.document
  g.navigator = saved.navigator
})

describe('variant selection in the graph', () => {
  const events = [...letters('T1', ['A', 'B']), ...letters('T2', ['A', 'C'])]

  test('edges and nodes off the selected path are drawn at 20% opacity', () => {
    const state = Object.assign(new ViewState(), { layout: 'flat' as const })
    state.set({ selectedVariant: ['A', 'B'] })
    const into = mount()
    new GraphView(state, data(events)).render(into as unknown as HTMLElement)
    const dimmedEdges = all(into, (n) => n.attributes.class === 'edge' && n.attributes.opacity === DIM)
    const dimmedNodes = all(into, (n) => n.attributes.opacity === DIM && n.attributes['data-node'] !== undefined)
    expect(all(into, (n) => n.attributes.class === 'edge').length).toBe(2)
    expect(dimmedEdges.length).toBe(1)
    expect(dimmedNodes.map((n) => n.attributes['data-node'])).toEqual(['C'])
  })

  test('with no selected variant nothing is dimmed', () => {
    const into = mount()
    new GraphView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    expect(all(into, (n) => n.attributes.opacity === DIM).length).toBe(0)
  })

  test('clicking the canvas clears the selected variant', () => {
    const state = new ViewState()
    state.set({ selectedVariant: ['A', 'B'] })
    const into = mount()
    new GraphView(state, data(events)).render(into as unknown as HTMLElement)
    all(into, (n) => n.nodeName === 'svg')[0].dispatch('click')
    expect(state.selectedVariant).toBeNull()
  })
})

describe('variant selection in the variants view', () => {
  const events = [
    ...letters('T1', ['A', 'B']),
    ...letters('T2', ['A', 'C']),
    ...letters('T3', ['A', 'C']),
  ]
  const rows = (into: FakeNode): FakeNode[] => all(into, (n) => n.attributes.class === 'variant')
  const pathOf = (row: FakeNode): FakeNode => all(row, (n) => n.attributes.class === 'variant-path')[0]

  test('clicking a row selects its path, clicking the same row again clears it', () => {
    const state = Object.assign(new ViewState(), { variantPaths: 'detailed' as const })
    const into = mount()
    new VariantsView(state, data(events)).render(into as unknown as HTMLElement)
    expect(pathOf(rows(into)[0]).textContent).toBe('A › C')
    rows(into)[0].dispatch('click')
    expect(state.selectedVariant).toEqual(['A', 'C'])
    rows(into)[0].dispatch('click')
    expect(state.selectedVariant).toBeNull()
  })

  test('the selected row label is indigo and no other row is', () => {
    const state = Object.assign(new ViewState(), { variantPaths: 'detailed' as const })
    const into = mount()
    new VariantsView(state, data(events)).render(into as unknown as HTMLElement)
    rows(into)[1].dispatch('click')
    expect(pathOf(rows(into)[1]).attributes.style).toContain(SELECTED_COLOUR)
    expect(pathOf(rows(into)[0]).attributes.style ?? '').not.toContain(SELECTED_COLOUR)
  })

  test('a selection made before rendering marks the matching row', () => {
    const state = Object.assign(new ViewState(), { variantPaths: 'detailed' as const })
    state.set({ selectedVariant: ['A', 'B'] })
    const into = mount()
    new VariantsView(state, data(events)).render(into as unknown as HTMLElement)
    expect(pathOf(rows(into)[1]).attributes.style).toContain(SELECTED_COLOUR)
  })
})

describe('side panel intent links', () => {
  test('each intent is a link to its event', () => {
    const events = [
      ev('T-1', 1000, { id: 'ev-1', raw_tool: 'Bash', command_head: 'pytest', intent: 'fix the parser' }),
      ev('T-2', 2000, { id: 'ev-2', raw_tool: 'Bash', command_head: 'pytest', intent: 'add a test' }),
    ]
    const graph = new FlowGraph(new ActivityMapper(DEFAULT_CONFIG.mapping), DEFAULT_CONFIG).build(TraceBuilder.build(events, 'task'), 'group')
    const into = mount()
    new SidePanel().render(into as unknown as HTMLElement, graph.nodes.find((n) => n.id === 'Run tests')!, graph)
    const links = all(into, (n) => n.nodeName === 'a' && n.attributes.class !== 'primary').map((n) => [n.attributes.href, n.textContent])
    expect(links).toEqual([['#event/ev-2', 'add a test'], ['#event/ev-1', 'fix the parser']])
  })
})

describe('proposal copy failure', () => {
  const proposal: Proposal = {
    id: 'abc12345',
    finding: 'Finding',
    evidence: [],
    target: '~/.claude/CLAUDE.md',
    text: HOSTILE,
    saving: { ms: 0, tokens: 0, basis: '' },
    status: 'open',
  }
  const copyButton = (root: FakeNode): FakeNode => all(root, (n) => n.nodeName === 'button' && n.textContent === 'Copy apply command')[0]
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

  test('a rejected clipboard write shows the failure note and still shows the command', async () => {
    g.navigator = { clipboard: { writeText: async (): Promise<void> => { throw new Error('denied') } } }
    const root = mount()
    new ProposalsView(new ViewState(), data([])).list(root as unknown as HTMLElement, [proposal])
    copyButton(root).dispatch('click')
    await tick()
    expect(root.textContent).toContain(COPY_FAILED)
    expect(root.textContent).toContain(ProposalsView.applyCommand('abc12345', HOSTILE))
  })

  test('a missing clipboard API shows the failure note and still shows the command', () => {
    g.navigator = {}
    const root = mount()
    new ProposalsView(new ViewState(), data([])).list(root as unknown as HTMLElement, [proposal])
    copyButton(root).dispatch('click')
    expect(root.textContent).toContain(COPY_FAILED)
    expect(root.textContent).toContain(ProposalsView.applyCommand('abc12345', HOSTILE))
  })
})

test('shell keeps its view state across a tab change', () => {
  const doc = new FakeDocument(['app'])
  ;(globalThis as any).document = doc
  const root = doc.createElement('div')
  const data = { caseName: 'c', events: [], config: DEFAULT_CONFIG, dismissed: [], generatedAt: 0, truncated: null } as any
  Shell.render(root as any, data)
  const first = (Shell as any).states.get(root)
  first.set({ selectedVariant: ['A', 'B'] })
  Shell.render(root as any, data)
  const second = (Shell as any).states.get(root)
  expect(second).toBe(first)
  expect(second.selectedVariant).toEqual(['A', 'B'])
})
