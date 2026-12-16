import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { EventDetailView } from './event-detail-view'
import { ScrollAnchor } from './scroll-anchor'
import { ViewState } from './state'
import { FakeDocument, FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const g = globalThis as { document?: unknown }

const event: ProcessEvent = {
  v: 1, id: 's-1:e1', ts: 0, run_id: 'r', session_id: 's-1', task_id: 'T-1', case: 'c', stage: 'Build',
  event_type: 'tool_call', raw_tool: 'Read', command_head: '', command_sub: '', file_paths: [],
  actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
  tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
}

describe('session names in the event view', () => {
  beforeEach(() => { g.document = new FakeDocument([]) })
  afterEach(() => { delete g.document })

  const text = (sessionNames?: Record<string, string>): string => {
    const root = new FakeNode('div')
    new EventDetailView(new ViewState(), { events: [event], config: DEFAULT_CONFIG, sessionNames }).render(root as unknown as HTMLElement, event.id)
    return root.textContent
  }

  test('shows the name in the breadcrumb and rows, and keeps the id', () => {
    const shown = text({ 's-1': 'Fix the graph' })
    expect(shown).toContain('r › Fix the graph › T-1')
    expect(shown).toContain('SessionFix the graph')
    expect(shown).toContain('Session ids-1')
  })

  test('falls back to the id', () => {
    expect(text()).toContain('r › s-1 › T-1')
    expect(text()).not.toContain('Session id')
  })
})

describe('long tool names in the event list', () => {
  beforeEach(() => { g.document = new FakeDocument([]) })
  afterEach(() => { delete g.document })

  test('shows the short name and keeps the full one for hover', () => {
    const e = { ...event, raw_tool: 'mcp__penpot__export_shape' }
    const root = new FakeNode('div')
    new EventDetailView(new ViewState(), { events: [e], config: DEFAULT_CONFIG }).render(root as unknown as HTMLElement, e.id)
    const find = (n: FakeNode): FakeNode | undefined => (n.attributes.class === 'tl-type' ? n : n.children.map(find).find(Boolean))
    const type = find(root)!
    expect(type.textContent).toBe('Tool call · export_shape')
    expect(type.attributes.title).toBe('Tool call · mcp__penpot__export_shape')
  })
})

describe('scroll anchor', () => {
  const page = (rowTop: number, scroller = { scrollTop: 0 }): HTMLElement => {
    const row = { getAttribute: () => '#event/s-1:e1', getBoundingClientRect: () => ({ top: rowTop - scroller.scrollTop }) }
    return { querySelector: () => scroller, querySelectorAll: () => [row] } as unknown as HTMLElement
  }

  test('puts the clicked row back where it was', () => {
    const anchor = ScrollAnchor.capture(page(300), 's-1:e1')!
    const scroller = { scrollTop: 0 }
    anchor.restore(page(900, scroller))
    expect(scroller.scrollTop).toBe(600)
  })

  test('there is no anchor when the row is not on the page', () => {
    expect(ScrollAnchor.capture(page(300), 'other')).toBeNull()
    expect(ScrollAnchor.capture(new FakeNode('div') as unknown as HTMLElement, 's-1:e1')).toBeNull()
  })
})
