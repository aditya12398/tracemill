import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView, type ViewerData } from './graph-view'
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

function render(events: ProcessEvent[], state = new ViewState()): FakeNode {
  const into = new FakeDocument(['app']).createElement('div')
  new GraphView(state, data(events)).render(into as unknown as HTMLElement)
  return into
}

const flow = (): ViewState => Object.assign(new ViewState(), { layout: 'flow' })
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
/** two tasks: read → edit → test → edit (going back), the test failing once */
const events = [
  ev('t1', 1000, { raw_tool: 'Read' }),
  ev('t1', 2000, { raw_tool: 'Edit', file_paths: ['a.ts'] }),
  ev('t1', 3000, { raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' }, duration_ms: 9000 }),
  ev('t1', 4000, { raw_tool: 'Edit', file_paths: ['a.ts'] }),
  ev('t2', 9000, { raw_tool: 'Read' }),
  ev('t2', 9500, { raw_tool: 'Edit', file_paths: ['a.ts'] }),
]

describe('flow layout on screen', () => {
  test('draws each step once, with Start and End', () => {
    const into = render(events, flow())
    expect(cls(into, 'node').map((n) => n.attributes['data-node'])).toEqual(['Read code', 'Edit code', 'Run tests'])
    expect(text(into, 'Start').length).toBe(1)
    expect(text(into, 'End').length).toBe(1)
  })

  test('a line going back is dashed, and each line says what it counts on hover', () => {
    const into = render(events, flow())
    const back = cls(into, 'flow-back')
    expect(back.length).toBe(1)
    const path = all(back[0], (n) => n.nodeName === 'path')[0]
    expect(path.attributes['stroke-dasharray']).toBeTruthy()
    expect(all(back[0], (n) => n.nodeName === 'title')[0].textContent).toContain('Run tests → Edit code: 1')
  })

  test('a step shows its events and failures, and no zero duration', () => {
    const into = render(events, flow())
    expect(into.textContent).toContain('✕ 1')
    expect(into.textContent).not.toMatch(/(^|[^0-9])0 ms/)
  })

  test('clicking a step selects it, and clicking the background clears that', () => {
    const state = flow()
    const into = render(events, state)
    cls(into, 'node')[1].dispatch('click')
    expect(state.selected).toBe('Edit code')
    all(into, (n) => n.nodeName === 'svg')[0].dispatch('click')
    expect(state.selected).toBeNull()
  })

  test('stage markers are not steps of the work', () => {
    const marked = [...events, ev('t1', 1500, { event_type: 'stage_move', raw_tool: '' })]
    const ids = cls(render(marked, flow()), 'node').map((n) => n.attributes['data-node'])
    expect(ids).not.toContain('Stage move')
    // the other layouts show every event, as before
    expect(cls(render(marked, Object.assign(new ViewState(), { layout: 'flat' })), 'node').map((n) => n.attributes['data-node'])).toContain('Stage move')
  })

  test('is the layout the viewer opens with', () => {
    expect(new ViewState().layout).toBe('flow')
  })
})
