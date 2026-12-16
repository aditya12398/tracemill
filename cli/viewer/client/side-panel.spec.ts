import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView, type ViewerData } from './graph-view'
import { SidePanel } from './side-panel'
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

/** two tests of the Run tests group (pytest and jest), one failing */
const runTests: ProcessEvent[] = [
  ev('T-1', 1000, { raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } }),
  ev('T-2', 1000, { raw_tool: 'Bash', command_head: 'jest' }),
]

/** the side panel as the shell draws it for the selected node */
function panel(state: ViewState, events: ProcessEvent[]): FakeNode {
  const model = GraphView.model(state, data(events))
  const into = new FakeDocument(['app']).createElement('div')
  const node = model.graph.nodes.find((n) => n.id === state.selected) ?? null
  const expand = (group: string): void => {
    const expanded = new Set(state.expanded)
    if (expanded.has(group)) expanded.delete(group)
    else expanded.add(group)
    state.set({ expanded })
  }
  new SidePanel(expand).render(into as unknown as HTMLElement, node, model.graph, model.variants, node === null ? [] : model.members.get(node.group) ?? [], node !== null && state.expanded.has(node.group))
  return into
}

function captions(into: FakeNode): string[][] {
  return all(into, (n) => n.attributes.class === 'stats').map((s) => all(s, (n) => n.attributes.class === 'caption').map((n) => n.textContent))
}

describe('side panel numbers', () => {
  test('first row: traces, events, avg duration, tokens; second row: failed, loops of 3+, idle waits', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const into = panel(state, runTests)
    expect(captions(into)).toEqual([
      ['Traces', 'Events', 'Avg duration', 'Tokens out'],
      ['Failed', 'Loops of 3+', 'Idle waits'],
    ])
  })

  test('failed shows the count and the share of the node events', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const into = panel(state, runTests)
    const failed = all(into, (n) => n.attributes.class === 'row' && n.children[0]?.textContent === 'Failed')[0]
    expect(failed.children[1].textContent).toBe('1 (50%)')
  })
})

describe('side panel node selection', () => {
  test('subline lists the member steps of the activity group', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const into = panel(state, runTests)
    expect(all(into, (n) => n.attributes.class === 'subline')[0].textContent).toBe('activity group · jest · pytest')
  })

  test('clicking a collapsed group selects it and does not expand it', () => {
    const state = new ViewState()
    const into = new FakeDocument(['app']).createElement('div')
    const view = new GraphView(state, data(runTests))
    state.on(() => view.render(into as unknown as HTMLElement))
    view.render(into as unknown as HTMLElement)
    all(into, (n) => n.attributes['data-node'] === 'Run tests')[0].dispatch('click')
    expect(state.selected).toBe('Run tests')
    expect(state.expanded.size).toBe(0)
  })

  test('the expand link lists the step count and expands the group', () => {
    const state = new ViewState()
    state.set({ selected: 'Run tests' })
    const into = panel(state, runTests)
    const link = all(into, (n) => n.attributes.class === 'expand')[0]
    expect(link.textContent).toBe('▸ Expand into 2 steps')
    link.dispatch('click')
    expect([...state.expanded]).toEqual(['Run tests'])
  })
})
