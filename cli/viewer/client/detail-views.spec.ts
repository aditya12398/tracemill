import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { AgentRunsView } from './agent-runs-view'
import { EventDetailView } from './event-detail-view'
import type { ViewerData } from './graph-view'
import { Router } from './router'
import { Shell } from './shell'
import { ViewState } from './state'
import { VariantsView } from './variants-view'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

// these tests are about counting and drawing loops, so any repeat counts; loop-rule.spec.ts covers what qualifies
const ANY_REPEAT = { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, loopFailures: 0 } }

const DASH = '–'

const LABELS = [
  'Time', 'Stage', 'Actor kind', 'Agent type', 'Agent id', 'Model', 'Raw tool', 'Command head', 'Command sub',
  'File paths', 'Intent', 'Status', 'Tests passed', 'Tests failed', 'Input tokens', 'Output tokens', 'Cache read',
  'Cache write', 'Duration', 'Commit sha', 'Decision question', 'Options', 'Choice', 'Prompt tag',
  'Context loss kind', 'Friction kind', 'Agent task', 'Parent event', 'Source', 'Approximate', 'Schema version',
]

const EMPTY_LABELS = LABELS.filter((l) => !['Time', 'Actor kind', 'Status', 'Source', 'Approximate', 'Schema version'].includes(l))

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

const FULL: ProcessEvent = {
  v: 1,
  id: 's1:tool-1',
  ts: Date.UTC(2026, 0, 2, 3, 4, 5),
  run_id: 'r1',
  session_id: 's1',
  task_id: 'T-1',
  case: 'c',
  stage: 'Build',
  event_type: 'friction',
  raw_tool: 'Bash',
  command_head: 'pytest',
  command_sub: '-k smoke',
  file_paths: ['src/a.ts', 'src/b.ts'],
  actor: { kind: 'agent', agent_id: 'a1', agent_type: 'Explore', model: 'model-x' },
  intent: 'Run the smoke tests',
  outcome: { status: 'fail', tests_passed: 3, tests_failed: 1 },
  tokens: { input: 11, output: 22, cache_read: 33, cache_write: 44 },
  duration_ms: 1500,
  commit_sha: 'abc123',
  source: 'backfill',
  approximate: true,
  decision: { question: 'Which?', options: ['A', 'B'], choice: 'A' },
  prompt_tag: 'correction',
  context_loss_kind: 'compaction',
  friction_kind: 'tool_error',
  agent_task: 'Check smoke',
  parent_event_id: 's1:spawn-1',
  agent_id: 'a1',
}

const EMPTY_EVENT: ProcessEvent = {
  v: 1,
  id: 'empty',
  ts: 0,
  run_id: '',
  session_id: '',
  task_id: '',
  case: '',
  stage: '',
  event_type: 'tool_call',
  raw_tool: '',
  command_head: '',
  command_sub: '',
  file_paths: [],
  actor: { kind: 'main' },
  intent: '',
  outcome: { status: 'unknown' },
  tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
  duration_ms: 0,
  commit_sha: '',
  source: 'live',
  approximate: false,
}

function agent(id: string, ts: number, calls: number, span: number, output: number, duration: number): ProcessEvent[] {
  const zero = { input: 0, output: 0, cache_read: 0, cache_write: 0 }
  const actor = { kind: 'agent' as const, agent_id: id, agent_type: 'Explore', model: 'model-m' }
  return [
    ev('T-1', ts, { id: `spawn-${id}`, event_type: 'agent_spawn', raw_tool: '', tokens: zero, agent_id: id, agent_task: `Task ${id}` }),
    ev('T-1', ts + 100, { id: `in-${id}`, raw_tool: 'Read', actor, tokens: { ...zero, output }, duration_ms: duration }),
    ev('T-1', ts + 200, { id: `ret-${id}`, event_type: 'agent_return', raw_tool: '', actor, tokens: zero, agent_id: id, agent_task: `Task ${id}`, agent_calls: calls, agent_span_ms: span }),
  ]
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

function link(root: FakeNode, text: string): FakeNode | undefined {
  return all(root, (n) => n.attributes.class === 'link' && n.textContent === text)[0]
}

function data(events: ProcessEvent[]): ViewerData {
  return { events, config: ANY_REPEAT }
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

function mount(): FakeNode {
  return new FakeDocument(['app']).createElement('div')
}

describe('event detail', () => {
  test('every field of a full event is rendered under its label', () => {
    const into = mount()
    new EventDetailView(new ViewState(), data([FULL])).render(into as unknown as HTMLElement, FULL.id)
    for (const label of LABELS) expect(rowValue(into, label)).toBeDefined()
    expect(rowValue(into, 'Intent')).toBe('Run the smoke tests')
    expect(rowValue(into, 'Output tokens')).toBe('22')
    expect(rowValue(into, 'Agent id')).toBe('a1')
    expect(rowValue(into, 'Approximate')).toBe('yes')
    expect(rowValue(into, 'Schema version')).toBe('1')
  })

  test('an all-empty event hides its empty fields instead of drawing a dash', () => {
    const into = mount()
    new EventDetailView(new ViewState(), data([EMPTY_EVENT])).render(into as unknown as HTMLElement, 'empty')
    for (const label of EMPTY_LABELS) expect(rowValue(into, label)).toBeUndefined()
    expect(all(into, (n) => n.textContent === DASH).length).toBe(0)
  })

  test('intent containing markup is rendered as text, not as an element', () => {
    const intent = '<img src=x onerror=alert(1)>'
    const into = mount()
    new EventDetailView(new ViewState(), data([{ ...EMPTY_EVENT, id: 'x', intent }])).render(into as unknown as HTMLElement, 'x')
    expect(rowValue(into, 'Intent')).toBe(intent)
    expect(all(into, (n) => n.nodeName === 'img').length).toBe(0)
  })

  test('previous and next links point to the neighbouring events of the same trace', () => {
    const events = [
      ev('T-1', 1000, { id: 'first' }),
      ev('T-1', 2000, { id: 'mid' }),
      ev('T-1', 3000, { id: 'last' }),
    ]
    const into = mount()
    new EventDetailView(new ViewState(), data(events)).render(into as unknown as HTMLElement, 'mid')
    expect(link(into, 'Previous event')?.attributes.href).toBe('#event/first')
    expect(link(into, 'Next event')?.attributes.href).toBe('#event/last')
  })

  test('an unknown event id shows the not-found message', () => {
    const into = mount()
    new EventDetailView(new ViewState(), data([FULL])).render(into as unknown as HTMLElement, 'nope')
    expect(into.textContent).toContain('Event not found.')
  })
})

describe('agent runs', () => {
  test('three agents give three rows of nine board columns, laid out by the stylesheet', () => {
    const events = [
      ...agent('a1', 1000, 2, 5000, 10, 100),
      ...agent('a2', 10000, 3, 8000, 20, 200),
      ...agent('a3', 20000, 4, 2000, 30, 300),
    ]
    const into = mount()
    new AgentRunsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    const rows = all(into, (n) => n.attributes.class === 'agent-row')
    expect(rows.length).toBe(3)
    expect(rows.map((r) => r.children.length)).toEqual([9, 9, 9])
    expect(rows[0].attributes.style).toBeUndefined()
  })

  test('spawns without a linked agent or without inner events and return are listed under known gaps', () => {
    const events = [
      ...agent('a1', 1000, 2, 5000, 10, 100),
      ev('T-1', 2000, { id: 'spawn-unlinked', event_type: 'agent_spawn', agent_id: '', agent_task: 'Unlinked' }),
      ev('T-1', 3000, { id: 'spawn-lost', event_type: 'agent_spawn', agent_id: 'a9', agent_task: 'Lost task' }),
    ]
    const into = mount()
    new AgentRunsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    const gaps = all(into, (n) => n.attributes.class === 'gap').map((n) => n.textContent)
    expect(all(into, (n) => n.textContent === 'Known gaps').length).toBeGreaterThan(0)
    expect(gaps.some((t) => t.includes('Lost task'))).toBe(true)
    expect(gaps.some((t) => t.includes('Unlinked'))).toBe(true)
  })

  test('zero agents shows the empty message', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data([ev('T-1', 1000)])).render(into as unknown as HTMLElement)
    expect(into.textContent).toContain('No subagent runs in this view.')
  })

  test('the timeline bar sits on the shared time axis, starting at the left for the first run', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data(agent('a1', 1000, 2, 5000, 10, 100))).render(into as unknown as HTMLElement)
    const bar = all(into, (n) => n.attributes.class === 'time-bar')[0]
    expect(bar.attributes.style).toContain('left: 0%')
  })

  test('200 runs render 25 rows and a show more link', () => {
    const events: ProcessEvent[] = []
    for (let i = 0; i < 200; i++) events.push(...agent(`a${i}`, i * 10000, 1, 1000, 1, 10))
    const into = mount()
    new AgentRunsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    expect(all(into, (n) => n.attributes.class === 'agent-row').length).toBe(25)
    expect(link(into, 'Show more')).toBeDefined()
  })

  test('show more adds 25 rows and never more than 200 DOM rows', () => {
    const events: ProcessEvent[] = []
    for (let i = 0; i < 260; i++) events.push(...agent(`a${i}`, i * 10000, 1, 1000, 1, 10))
    const into = mount()
    new AgentRunsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    for (let i = 0; i < 10; i++) link(into, 'Show more')?.dispatch('click')
    expect(all(into, (n) => n.attributes.class === 'agent-row').length).toBe(200)
    expect(link(into, 'Show more')).toBeUndefined()
  })

  test('the agent detail lists the events of that agent', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data(agent('a1', 1000, 2, 5000, 10, 100))).renderAgent(into as unknown as HTMLElement, 'a1')
    expect(all(into, (n) => n.nodeName === 'a' && n.attributes.href === '#event/in-a1').length).toBe(1)
  })
})

describe('variants', () => {
  test('variant counts match a hand count and the path is joined with arrows', () => {
    const events = [
      ...letters('T1', ['A', 'B']),
      ...letters('T2', ['A', 'B']),
      ...letters('T3', ['A', 'B', 'C']),
    ]
    const into = mount()
    new VariantsView(Object.assign(new ViewState(), { variantPaths: 'detailed' as const }), data(events)).render(into as unknown as HTMLElement)
    const rows = all(into, (n) => n.attributes.class === 'variant')
    expect(rows.length).toBe(2)
    expect(rows[0].textContent).toContain('A › B')
    expect(rows[0].textContent).toContain('2')
    expect(rows[1].textContent).toContain('A › B › C')
    expect(rows[1].textContent).toContain('1')
  })

  test('a single variant renders one row', () => {
    const into = mount()
    new VariantsView(Object.assign(new ViewState(), { variantPaths: 'detailed' as const }), data(letters('T1', ['A']))).render(into as unknown as HTMLElement)
    expect(all(into, (n) => n.attributes.class === 'variant').length).toBe(1)
  })

  test('100 variants render 25 rows and a show more link', () => {
    const events: ProcessEvent[] = []
    for (let i = 0; i < 100; i++) events.push(ev(`T${i}`, 1000, { raw_tool: `Tool${i}` }))
    const into = mount()
    new VariantsView(Object.assign(new ViewState(), { variantPaths: 'detailed' as const }), data(events)).render(into as unknown as HTMLElement)
    expect(all(into, (n) => n.attributes.class === 'variant').length).toBe(25)
    expect(link(into, 'Show more')).toBeDefined()
  })

  test('a repeated activity shows under rework and loops', () => {
    const n = DEFAULT_CONFIG.thresholds.loopCount
    const events = Array.from({ length: n }, (_, i) => ev('T-1', i * 1000, { id: `l${i}`, raw_tool: 'Read' }))
    const into = mount()
    new VariantsView(Object.assign(new ViewState(), { variantPaths: 'detailed' as const }), data(events)).render(into as unknown as HTMLElement)
    expect(all(into, (x) => x.textContent === 'Rework and loops').length).toBeGreaterThan(0)
    expect(all(into, (x) => x.attributes.class === 'flag').length).toBeGreaterThan(0)
  })
})

describe('router', () => {
  test('parse and link round trip', () => {
    expect(Router.parse(Router.link('graph'))).toEqual({ tab: 'graph' })
    expect(Router.parse(Router.link('variants'))).toEqual({ tab: 'variants' })
    expect(Router.parse(Router.link('agents', 'a1'))).toEqual({ tab: 'agents', agent: 'a1' })
    expect(Router.parse(Router.link('event', 's1:tool-1'))).toEqual({ tab: 'event', event: 's1:tool-1' })
    expect(Router.link('event', 's1:tool-1')).toBe('#event/s1:tool-1')
  })

  test('an empty hash is the graph tab', () => {
    expect(Router.parse('')).toEqual({ tab: 'graph' })
  })
})

describe('shell routing', () => {
  test('the variants hash mounts the variants list', () => {
    g.location = { hash: '#variants' }
    const doc = new FakeDocument(['app'])
    g.document = doc
    const root = doc.getElementById('app')!
    Shell.render(root as unknown as HTMLElement, { caseName: 'demo', events: letters('T1', ['A', 'B']), config: ANY_REPEAT, truncated: null })
    all(root, (n) => n.attributes['data-control'] === 'paths:detailed')[0].dispatch('click')
    expect(all(root, (n) => n.attributes.class === 'variant').length).toBe(1)
  })
})
