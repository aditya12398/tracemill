import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'
import { Router } from './router'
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

const g = globalThis as { document?: unknown; location?: unknown }
let savedDocument: unknown
let savedLocation: unknown

beforeEach(() => {
  savedDocument = g.document
  savedLocation = g.location
})

afterEach(() => {
  g.document = savedDocument
  g.location = savedLocation
})

/** two tests of the Run tests group (pytest and jest), one failing */
const runTests: ProcessEvent[] = [
  ev('T-1', 1000, { raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } }),
  ev('T-2', 1000, { raw_tool: 'Bash', command_head: 'jest' }),
]
const other: ProcessEvent[] = [ev('T-3', 2000, { raw_tool: 'Read' })]

describe('router events route', () => {
  test('the node id after the slash is decoded', () => {
    expect(Router.parse('#events/Run%20tests')).toEqual({ tab: 'events', node: 'Run tests' })
    expect(Router.parse('#events/Run tests')).toEqual({ tab: 'events', node: 'Run tests' })
  })

  test('a node id with a slash stays whole', () => {
    expect(Router.parse('#events/Run%20tests%2Fpytest')).toEqual({ tab: 'events', node: 'Run tests/pytest' })
  })
})

describe('graph node events', () => {
  test('the events of one node, in the graph under the current state', () => {
    const state = new ViewState()
    const picked = GraphView.nodeEvents(state, { events: [...runTests, ...other], config: DEFAULT_CONFIG }, 'Run tests')
    expect(picked.map((e) => e.id).sort()).toEqual(['e:1000:T-1', 'e:1000:T-2'])
  })

  test('an unknown node has no events', () => {
    const state = new ViewState()
    expect(GraphView.nodeEvents(state, { events: runTests, config: DEFAULT_CONFIG }, 'Nope')).toEqual([])
  })
})

describe('shell events route', () => {
  function mount(hash: string, events: ProcessEvent[]): FakeNode {
    g.location = { hash }
    const doc = new FakeDocument(['app'])
    g.document = doc
    const root = doc.getElementById('app')!
    Shell.render(root as unknown as HTMLElement, { caseName: 'demo', events, config: DEFAULT_CONFIG, truncated: null })
    return root as unknown as FakeNode
  }

  test('the breadcrumb reads Graph then the node, and Graph links back to the graph', () => {
    const root = mount('#events/Run%20tests', [...runTests, ...other])
    const crumbs = all(root, (n) => n.attributes.class === 'crumbs')[0]
    expect(crumbs.textContent).toBe('Graph › Run tests')
    const graph = all(crumbs, (n) => n.nodeName === 'a')[0]
    expect(graph.attributes.href).toBe('#graph')
  })

  test('the route lists the events of the node, each linking to its event', () => {
    const root = mount('#events/Run%20tests', [...runTests, ...other])
    const links = all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#event/'))
    expect(links.map((n) => n.attributes.href).sort()).toEqual(['#event/e:1000:T-1', '#event/e:1000:T-2'])
  })

  test('the graph tab stays highlighted on the events route', () => {
    const root = mount('#events/Run%20tests', runTests)
    expect(all(root, (n) => n.attributes.class === 'tab active').map((n) => n.textContent)).toEqual(['Graph'])
  })
})
