import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { Controls } from './controls'
import { GraphView, type ViewerData } from './graph-view'
import { GridLayout } from './grid-layout'
import { Shell } from './shell'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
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

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

function text(root: FakeNode, value: string): FakeNode[] {
  return all(root, (n) => n.nodeName !== '#text' && n.textContent === value && n.children.every((c) => c.nodeName === '#text'))
}

const g = globalThis as { document?: unknown; location?: unknown }
let savedDocument: unknown
let savedLocation: unknown

beforeEach(() => {
  savedDocument = g.document
  savedLocation = g.location
  g.document = new FakeDocument(['app'])
})

afterEach(() => {
  g.document = savedDocument
  g.location = savedLocation
})

/** N traces, each doing steps S1..SN in order: a single-path chain of N nodes */
function chainEvents(steps: number, traces = 20, failing: string | null = null): ProcessEvent[] {
  const out: ProcessEvent[] = []
  for (let t = 0; t < traces; t++) {
    for (let s = 1; s <= steps; s++) {
      const status = failing === `S${s}` ? 'fail' : 'ok'
      out.push(ev(`C${t}`, s * 1000, { raw_tool: `S${s}`, outcome: { status } }))
    }
  }
  return out
}

function data(events: ProcessEvent[]): ViewerData {
  return { events, config: DEFAULT_CONFIG }
}

/** this file is about the folded layout, which is no longer the default */
const folded = (): ViewState => Object.assign(new ViewState(), { layout: 'folded' as const })

function render(events: ProcessEvent[], state = folded()): FakeNode {
  const into = new FakeDocument(['app']).createElement('div')
  new GraphView(state, data(events)).render(into as unknown as HTMLElement)
  return into
}

function viewBoxHeight(into: FakeNode): number {
  const svg = all(into, (n) => n.attributes.class === 'graph-svg')[0]
  return Number(svg.attributes.viewBox.split(' ')[3])
}

function mount(hash: string, events: ProcessEvent[]): FakeNode {
  g.location = { hash }
  const doc = new FakeDocument(['app'])
  g.document = doc
  const root = doc.getElementById('app')!
  Shell.render(root as unknown as HTMLElement, { caseName: 'demo', events, config: DEFAULT_CONFIG, truncated: null })
  return root as unknown as FakeNode
}

function nodeIds(into: FakeNode): string[] {
  return all(into, (n) => n.attributes['data-node'] !== undefined).map((n) => n.attributes['data-node'])
}

describe('folded graph', () => {
  test('a long chain renders one folded node with a card behind it, a chevron and the step count', () => {
    const into = render(chainEvents(9))
    expect(nodeIds(into)).toEqual(['fold:S1'])
    const group = all(into, (n) => n.attributes['data-node'] === 'fold:S1')[0]
    expect(all(group, (n) => n.attributes.class === 'fold-card').length).toBe(1)
    expect(text(group, '▸').length).toBe(1)
    expect(text(group, '9 steps folded').length).toBe(1)
  })

  test('layout Flat renders today\'s nodes, one per step, and no folded node', () => {
    const state = folded()
    state.set({ layout: 'flat' })
    const into = render(chainEvents(9), state)
    expect(nodeIds(into).sort()).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9'])
  })

  test('a step that mostly fails stays visible and splits the chain', () => {
    const into = render(chainEvents(9, 20, 'S5'))
    const ids = nodeIds(into).sort()
    expect(ids).toContain('S5')
    expect(ids).toContain('fold:S1')
    expect(ids).toContain('fold:S6')
    expect(ids).not.toContain('S1')
  })

  test('an unfolded chain shows its steps, and a 30-step chain fits the fitted rows x 110 + 130 with no wrap stubs', () => {
    const state = folded()
    // in All detail a node is group/step, so the first step's fold id is fold:S1/S1
    state.set({ detail: 'all', unfolded: new Set(['fold:S1/S1']) })
    const into = render(chainEvents(30), state)
    expect(nodeIds(into).length).toBe(30)
    expect(all(into, (n) => n.attributes.class === 'wrap').length).toBe(0)
    // the rows fit chooses for 30 nodes in the 1010 x 700 test pane
    expect(viewBoxHeight(into)).toBeLessThanOrEqual(GridLayout.fit(30, { w: 1010, h: 700 }).rows * 110 + 130)
  })

  test('the graph svg keeps the viewBox and scales to its pane', () => {
    const svg = all(render(chainEvents(9)), (n) => n.attributes.class === 'graph-svg')[0]
    expect(svg.attributes.viewBox).toMatch(/^0 0 \d+ \d+$/)
    expect(svg.attributes.width).toBe('100%')
  })
})

describe('folded controls', () => {
  test('the Layout select sits in the filter row and shows the layout in use', () => {
    const root = new FakeDocument(['app']).createElement('div')
    const state = folded()
    Controls.render(root as unknown as HTMLElement, state, data(chainEvents(3)))
    const select = all(root, (n) => n.attributes['data-control'] === 'layout')[0]
    expect(select).toBeDefined()
    expect(select.children.map((o) => o.textContent)).toEqual(['Flow', 'Folded', 'Flat'])
    expect((select as unknown as { value: string }).value).toBe('folded')
  })
})

/** the app with the Layout control set to Folded */
function mountFolded(hash: string, events: ProcessEvent[]): FakeNode {
  const root = mount(hash, events)
  const select = all(root, (n) => n.attributes['data-control'] === 'layout')[0]
  ;(select as unknown as { value: string }).value = 'folded'
  select.dispatch('change')
  return root
}

describe('folded side panel and app', () => {
  test('selecting the folded node lists its steps and opens it; the step panel can fold the chain again', () => {
    const root = mountFolded('#graph', chainEvents(9))
    all(root, (n) => n.attributes['data-node'] === 'fold:S1')[0].dispatch('click')
    const side = all(root, (n) => n.attributes.class === 'side')[0]
    expect(text(side, 'Folded group · 9 steps').length).toBe(1)
    expect(text(side, 'S1').length).toBeGreaterThan(0)
    const open = all(side, (n) => n.textContent === 'Open the 9 steps' && n.children.every((c) => c.nodeName === '#text'))[0]
    open.dispatch('click')
    expect(nodeIds(root).sort()).toContain('S1')
    expect(nodeIds(root)).not.toContain('fold:S1')
    all(root, (n) => n.attributes['data-node'] === 'S2')[0].dispatch('click')
    const fold = all(root, (n) => n.textContent === 'Fold this chain' && n.children.every((c) => c.nodeName === '#text'))[0]
    fold.dispatch('click')
    expect(nodeIds(root)).toEqual(['fold:S1'])
  })

  test('the whole app at #graph renders without error for folded and flat', () => {
    const folded = mountFolded('#graph', chainEvents(9))
    expect(nodeIds(folded)).toEqual(['fold:S1'])
    const flat = mountFolded('#graph', chainEvents(9))
    const select = all(flat, (n) => n.attributes['data-control'] === 'layout')[0] as unknown as { value: string }
    select.value = 'flat'
    all(flat, (n) => n.attributes['data-control'] === 'layout')[0].dispatch('change')
    expect(nodeIds(flat)).toContain('S1')
  })
})

describe('folded labels stay inside the graph', () => {
  test('a branchy 60-step graph with unfolded chains: node boxes and edge labels inside the viewBox', () => {
    const events = chainEvents(60, 20)
    // one trace branches off step 10 into X and rejoins at step 11
    for (let s = 1; s <= 11; s++) events.push(ev('B', s * 1000, { raw_tool: s === 11 ? 'S11' : `S${s}` }))
    events.push(ev('B', 12000, { raw_tool: 'X' }))
    const state = folded()
    state.set({ detail: 'all', unfolded: new Set(['fold:S1/S1']) })
    const into = render(events, state)
    const [, , w, h] = all(into, (n) => n.attributes.class === 'graph-svg')[0].attributes.viewBox.split(' ').map(Number)
    for (const id of nodeIds(into)) {
      const group = all(into, (n) => n.attributes['data-node'] === id)[0]
      const [x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(group.attributes.transform)!.slice(1).map(Number)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(x + 210).toBeLessThanOrEqual(w)
      expect(y + 56).toBeLessThanOrEqual(h)
    }
    for (const label of all(into, (n) => n.attributes.class === 'edge-count')) {
      expect(Number(label.attributes.x)).toBeLessThanOrEqual(w)
    }
  })
})
