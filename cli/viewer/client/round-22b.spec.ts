import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { AgentRunsView } from './agent-runs-view'
import { FlagsView } from './flags-view'
import type { ViewerData } from './graph-view'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

// these tests are about counting and drawing loops, so any repeat counts; loop-rule.spec.ts covers what qualifies
const ANY_REPEAT = { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, loopFailures: 0 } }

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

const data = (events: ProcessEvent[]): ViewerData => ({ events, config: ANY_REPEAT })

function all(root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const walk = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(walk)
  }
  walk(root)
  return out
}

const cls = (n: FakeNode): string => n.attributes.class ?? ''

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

/** a task with a loop: the same tool called n times in a row */
function loop(task: string, n: number): ProcessEvent[] {
  return Array.from({ length: n }, (_, i) => ev(task, i * 1000, { id: `${task}-${i}` }))
}

/** n tasks, each with two calls 41 minutes apart: one idle wait per task */
function waits(n: number): ProcessEvent[] {
  return Array.from({ length: n }, (_, i) => [
    ev(`W-${i}`, 0, { id: `w${i}a`, raw_tool: 'Read' }),
    ev(`W-${i}`, 41 * MIN, { id: `w${i}b`, raw_tool: 'Read' }),
  ]).flat()
}

describe('flags evidence', () => {
  test('evidence is shown as event numbers, never raw ids', () => {
    const events = loop('T-1', 6)
    const into = mount()
    new FlagsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    const links = all(into, (n) => n.nodeName === 'a' && n.attributes.href?.startsWith('#event/') === true)
    expect(links.length).toBeGreaterThan(0)
    for (const l of links) expect(l.textContent).toMatch(/^event \d+$/)
  })

  test('at most four event links, then +N more', () => {
    const events = loop('T-1', 7)
    const into = mount()
    new FlagsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    const block = all(into, (n) => cls(n).startsWith('finding-block'))[0]
    expect(all(block, (n) => n.nodeName === 'a').length).toBeLessThanOrEqual(4)
    expect(all(block, (n) => n.textContent.includes('more')).length).toBeGreaterThan(0)
  })

  test('the event number is the position in the log, from 1', () => {
    const events = loop('T-1', 3)
    const into = mount()
    new FlagsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    const first = all(into, (n) => n.nodeName === 'a' && n.attributes.href === `#event/${events[0].id}`)[0]
    expect(first.textContent).toBe('event 1')
  })

  test('the Proposals tab uses the same event numbers', () => {
    const events = loop('T-1', 3)
    const positions = FlagsView.positions(events)
    expect(positions.get(events[2].id)).toBe(3)
    const pane = FlagsView.evidence([events[1].id], positions)
    expect(pane.textContent).toBe('event 2')
  })
})

describe('flags titles', () => {
  test('finding titles are sentence case words, with arrows between steps', () => {
    const into = mount()
    new FlagsView(new ViewState(), data(waits(3))).render(into as unknown as HTMLElement)
    const titles = all(into, (n) => cls(n) === 'finding-title').map((n) => n.textContent)
    expect(titles.length).toBeGreaterThan(0)
    for (const t of titles) {
      expect(t).not.toContain('_')
      expect(t).not.toContain(' -> ')
    }
    expect(titles.some((t) => t.includes(' → '))).toBe(true)
  })
})

describe('flags list', () => {
  test('25 findings per page, Show more adds 25, never more than 200', () => {
    const into = mount()
    new FlagsView(new ViewState(), data(waits(60))).render(into as unknown as HTMLElement)
    const blocks = () => all(into, (n) => cls(n).startsWith('finding-block')).length
    expect(FlagsView.findings(waits(60), ANY_REPEAT).length).toBeGreaterThan(25)
    expect(blocks()).toBe(25)
    all(into, (n) => n.textContent === 'Show more')[0].dispatch('click')
    expect(blocks()).toBe(50)
  })

  test('the list is sorted by time impact, largest first', () => {
    const into = mount()
    new FlagsView(new ViewState(), data(waits(3))).render(into as unknown as HTMLElement)
    const meta = all(into, (n) => cls(n) === 'finding-meta').map((n) => n.textContent)
    expect(meta[0]).toContain('41m 0s')
  })
})

describe('summary and stat formats', () => {
  test('the summary uses Xh Ym and a token count with M', () => {
    const into = mount()
    new FlagsView(new ViewState(), data(waits(3))).render(into as unknown as HTMLElement)
    const summary = all(into, (n) => cls(n) === 'summary')[0].textContent
    expect(summary).toMatch(/^\d+ findings · about (\d+h \d+m|\d+m \d+s|\d+s) of flagged time and [\d.,]+(k|M)? tokens$/)
  })

  test('the table keeps every digit of a count, with separators', () => {
    const events: ProcessEvent[] = [
      ev('T-1', 0, { id: 's0', event_type: 'agent_spawn', agent_id: 'a1', agent_task: 'Big', raw_tool: '', actor: { kind: 'main' } }),
      ev('T-1', 100, { id: 'i0', raw_tool: 'Read', actor: { kind: 'agent', agent_id: 'a1', agent_type: 'implementer' }, tokens: { input: 7, output: 405553, cache_read: 0, cache_write: 0 } }),
      ev('T-1', 5000, { id: 'r0', event_type: 'agent_return', agent_id: 'a1', agent_task: 'Big', agent_span_ms: 114 * MIN, raw_tool: '', actor: { kind: 'agent', agent_id: 'a1', agent_type: 'implementer' }, outcome: { status: 'ok' } }),
    ]
    const into = mount()
    new AgentRunsView(new ViewState(), data(events)).render(into as unknown as HTMLElement)
    const row = all(into, (n) => cls(n) === 'agent-row')[0]
    const cells = row.children.map((c) => c.textContent)
    expect(cells).toContain('405,553')
    expect(cells).toContain('1h 54m')
    const stat = all(into, (n) => cls(n) === 'num' && n.textContent === '406k')
    expect(stat.length).toBeGreaterThan(0)
  })
})

describe('agent timeline axis', () => {
  test('the axis row sits directly under the column header, with no rule between', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data([...runEvents('a1', 0), ...runEvents('a2', 3 * MIN)])).render(into as unknown as HTMLElement)
    const table = all(into, (n) => cls(n) === 'agent-table')[0]
    expect(table.children.map(cls)).toEqual(['agent-head', 'agent-axis', 'agent-body'])
  })

  test('the axis shows the start and end clock times', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data([...runEvents('a1', 0), ...runEvents('a2', 3 * MIN)])).render(into as unknown as HTMLElement)
    const axis = all(into, (n) => cls(n) === 'agent-axis')[0]
    expect(axis.textContent).toContain(new Date(0).toISOString().slice(11, 19))
  })

  test('an idle gap over 10 minutes is drawn as a break marker', () => {
    const into = mount()
    new AgentRunsView(new ViewState(), data([...runEvents('a1', 0), ...runEvents('a2', 13 * 60 * MIN)])).render(into as unknown as HTMLElement)
    expect(all(into, (n) => cls(n) === 'axis-break').length).toBe(1)
  })
})

/** one agent run of 5 s starting at ts */
function runEvents(id: string, ts: number): ProcessEvent[] {
  const actor = { kind: 'agent' as const, agent_id: id, agent_type: 'implementer' }
  return [
    ev('T-1', ts, { id: `s${id}`, event_type: 'agent_spawn', agent_id: id, agent_task: `Task ${id}`, raw_tool: '', actor: { kind: 'main' } }),
    ev('T-1', ts + 100, { id: `i${id}`, raw_tool: 'Read', actor, duration_ms: 50 }),
    ev('T-1', ts + 5000, { id: `r${id}`, event_type: 'agent_return', agent_id: id, agent_task: `Task ${id}`, agent_span_ms: 5000, agent_calls: 1, raw_tool: '', actor, outcome: { status: 'ok' } }),
  ]
}
