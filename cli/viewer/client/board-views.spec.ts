import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { AgentRunsView } from './agent-runs-view'
import { EventDetailView } from './event-detail-view'
import { FlagsView } from './flags-view'
import type { ViewerData } from './graph-view'
import { GraphView } from './graph-view'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const MIN = 60000

function ev(task: string, ts: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1,
    id: `e:${ts}:${task}`,
    ts,
    run_id: 'r1',
    session_id: 's1',
    task_id: task,
    case: 'c',
    stage: 'Backend',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...over,
  }
}

/** one subagent run: spawn, one inner call, return */
function run(id: string, ts: number, type: string): ProcessEvent[] {
  const actor = { kind: 'agent' as const, agent_id: id, agent_type: type }
  return [
    ev('T-1', ts, { id: `s-${id}`, event_type: 'agent_spawn', agent_id: id, agent_task: `Task ${id}`, raw_tool: '', actor: { kind: 'main' } }),
    ev('T-1', ts + 100, { id: `i-${id}`, raw_tool: 'Read', actor, tokens: { input: 7, output: 10, cache_read: 3, cache_write: 0 }, duration_ms: 50 }),
    ev('T-1', ts + 5000, { id: `r-${id}`, event_type: 'agent_return', agent_id: id, agent_task: `Task ${id}`, agent_span_ms: 5000, agent_calls: 1, raw_tool: '', actor, outcome: { status: 'ok' } }),
  ]
}

const data = (events: ProcessEvent[]): ViewerData => ({ events, config: DEFAULT_CONFIG })

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

function mount(): FakeNode {
  return new FakeDocument(['app']).createElement('div')
}

const g = globalThis as { document?: unknown; localStorage?: unknown }
let saved: { document?: unknown; localStorage?: unknown } = {}

beforeEach(() => {
  saved = { document: g.document, localStorage: g.localStorage }
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  }
})

afterEach(() => {
  g.document = saved.document
  g.localStorage = saved.localStorage
})

describe('board 03 retrospect: finding colours', () => {
  test('rework and loop are red, idle, user wait and high cost amber, context break grey, deviation green', () => {
    expect(FlagsView.colour('rework')).toBe('#c8432b')
    expect(FlagsView.colour('loop')).toBe('#c8432b')
    expect(FlagsView.colour('idle_wait')).toBe('#b3841f')
    expect(FlagsView.colour('user_wait')).toBe('#b3841f')
    expect(FlagsView.colour('high_cost')).toBe('#b3841f')
    expect(FlagsView.colour('context_break')).toBe('#7a6f63')
    expect(FlagsView.colour('deviation')).toBe('#6f8240')
  })

  test('off track and rough handoff have their names, a colour of their own, and read as a measure', () => {
    expect(FlagsView.kindLabel('drift')).toBe('Off track')
    expect(FlagsView.kindLabel('handoff_gap')).toBe('Rough handoff')
    const taken = ['rework', 'loop', 'idle_wait', 'user_wait', 'high_cost', 'context_break', 'deviation'].map((k) => FlagsView.colour(k as never))
    expect(taken).not.toContain(FlagsView.colour('drift'))
    expect(taken).not.toContain(FlagsView.colour('handoff_gap'))
    expect(FlagsView.colour('drift')).not.toBe(FlagsView.colour('handoff_gap'))
    const flag = { id: 'x', trace_id: 't', evidence: [], at: 0, label: 'stall', measure: 30, unit: 'count' as const }
    expect(FlagsView.measure({ ...flag, kind: 'drift' })).toBe('30 steps')
    expect(FlagsView.measure({ ...flag, kind: 'handoff_gap', label: 'failed', measure: 1 })).toBe('1 event')
  })
})

describe('board 03 retrospect: master detail', () => {
  const SOFT: ProcessEvent[] = [
    ev('T-1', 0, { id: 'd0', event_type: 'stage_move', stage: 'Requirements', raw_tool: '' }),
    ev('T-1', 1000, { id: 'd1', event_type: 'stage_move', stage: 'Backend', raw_tool: '' }),
    ev('T-1', 2000, { id: 'l1' }),
    ev('T-2', 4000, { id: 'i0', raw_tool: 'Read' }),
    ev('T-2', 4000 + 41 * MIN, { id: 'i1', raw_tool: 'Read' }),
  ]

  test('summary line counts findings and the right pane has the proposal section', () => {
    const into = mount()
    const state = new ViewState()
    new FlagsView(state, data(SOFT)).render(into as unknown as HTMLElement)
    const count = FlagsView.findings(SOFT, DEFAULT_CONFIG).length
    expect(all(into, (n) => n.attributes.class === 'summary')[0].textContent).toContain(`${count} findings`)
    expect(all(into, (n) => n.attributes.class === 'proposal-head')[0].textContent).toBe('Proposed guardrail')
  })

  test('each finding is a block with a kind label, a title and meta; the selected one is marked', () => {
    const into = mount()
    const state = new ViewState()
    new FlagsView(state, data(SOFT)).render(into as unknown as HTMLElement)
    const blocks = all(into, (n) => (n.attributes.class ?? '').startsWith('finding-block'))
    expect(blocks.length).toBe(FlagsView.findings(SOFT, DEFAULT_CONFIG).length)
    expect(blocks[0].attributes.class).toBe('finding-block selected')
    expect(all(blocks[0], (n) => n.attributes.class === 'kind').length).toBe(1)
  })

  test('selecting a finding puts it in the right pane and keeps the Dismiss and Edit text actions', () => {
    const into = mount()
    const state = new ViewState()
    const view = new FlagsView(state, data(SOFT))
    state.on(() => view.render(into as unknown as HTMLElement))
    view.render(into as unknown as HTMLElement)
    const blocks = all(into, (n) => (n.attributes.class ?? '').startsWith('finding-block'))
    expect(blocks.length).toBeGreaterThan(1)
    blocks[1].dispatch('click')
    const detail = all(into, (n) => n.attributes.class === 'finding-detail')[0]
    expect(detail.textContent).toContain('What happened')
    expect(all(into, (n) => n.attributes.class === 'finding-block selected').length).toBe(1)
    expect(state.selectedFinding).not.toBeNull()
    const hasProposal = all(into, (n) => n.textContent === 'Copy apply command').length > 0
    if (hasProposal) {
      expect(all(into, (n) => n.textContent === 'Edit text').length).toBeGreaterThan(0)
      expect(all(into, (n) => n.textContent === 'Dismiss').length).toBeGreaterThan(0)
    } else {
      expect(detail.textContent).toContain('No proposal for this finding.')
    }
  })
})

describe('board 04 event detail', () => {
  const TASK: ProcessEvent[] = Array.from({ length: 40 }, (_, i) => ev('T-1', i * 1000, { id: `t${i}`, raw_tool: 'Read' }))

  test('empty fields are hidden, not drawn as a dash', () => {
    const into = mount()
    new EventDetailView(new ViewState(), data(TASK)).render(into as unknown as HTMLElement, 't3')
    expect(all(into, (n) => n.textContent === '–').length).toBe(0)
    expect(all(into, (n) => n.attributes.class === 'row' && n.children[0]?.textContent === 'Parent event').length).toBe(0)
  })

  test('the timeline shows at most 25 rows and marks the selected event', () => {
    const into = mount()
    new EventDetailView(new ViewState(), data(TASK)).render(into as unknown as HTMLElement, 't3')
    const rows = all(into, (n) => n.attributes.class === 'tl-row' || n.attributes.class === 'tl-row selected')
    expect(rows.length).toBe(25)
    expect(all(into, (n) => n.attributes.class === 'tl-row selected').length).toBe(1)
  })

  test('the subheader counts the shown events of the task', () => {
    const into = mount()
    new EventDetailView(new ViewState(), data(TASK)).render(into as unknown as HTMLElement, 't3')
    expect(all(into, (n) => n.attributes.class === 'subheader')[0].textContent).toContain('Task: T-1 · 25 of 40 events shown')
  })
})

describe('board 05 agent runs', () => {
  const runs = (count: number): ProcessEvent[] => Array.from({ length: count }, (_, i) => run(`a${i}`, i * 10000, i % 2 === 0 ? 'implementer' : 'kb-lookup')).flat()

  test('the stat strip has five captions in order', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data(runs(3))).render(into as unknown as HTMLElement)
    const captions = all(into, (n) => n.attributes.class === 'caption').map((n) => n.textContent)
    expect(captions.slice(0, 4)).toEqual(['agent runs', 'output tokens by agents', 'share of all output', 'agent time, summed'])
    expect(captions[4].startsWith('most output, from ')).toBe(true)
  })

  test('the table header has the board columns', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data(runs(2))).render(into as unknown as HTMLElement)
    const head = all(into, (n) => n.attributes.class === 'agent-head')[0]
    expect(head.children.map((c) => c.textContent)).toEqual(['Agent task', 'Type', 'Model', 'Span', 'Calls', 'Output', 'New input', 'Cache read', 'Timeline'])
  })

  test('the timeline bar is coloured by agent type from the board palette', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data(runs(2))).render(into as unknown as HTMLElement)
    const bars = all(into, (n) => n.attributes.class === 'time-bar')
    expect(bars[0].attributes.style).toContain('#2f4b6e')
    expect(bars[1].attributes.style).toContain('#b3841f')
  })

  test('25 rows per page and each Show more adds 25', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data(runs(60))).render(into as unknown as HTMLElement)
    expect(all(into, (n) => n.attributes.class === 'agent-row').length).toBe(25)
    const more = all(into, (n) => n.textContent === 'Show more')[0]
    more.dispatch('click')
    expect(all(into, (n) => n.attributes.class === 'agent-row').length).toBe(50)
  })
})

describe('board graph: scales to its pane', () => {
  test('the svg uses a viewBox that fits its pane and the legend is outside it', () => {
    const into = mount()
    const events = [ev('T1', 0, { raw_tool: 'A' }), ev('T1', 1000, { raw_tool: 'B' })]
    new GraphView(Object.assign(new ViewState(), { layout: 'folded' as const }), data(events)).render(into as unknown as HTMLElement)
    const svg = all(into, (n) => n.attributes.class === 'graph-svg')[0]
    expect(svg.attributes.width).toBe('100%')
    expect(svg.attributes.height).toBe('100%')
    expect(svg.attributes.preserveAspectRatio).toBe('xMidYMin meet')
    expect(svg.attributes.viewBox).toMatch(/^0 0 \d+ \d+$/)
    expect(all(svg, (n) => n.attributes.class === 'legend').length).toBe(0)
    expect(all(into, (n) => n.attributes.class === 'legend-bar').length).toBe(1)
  })
})
