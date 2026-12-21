import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../hooks/process/event'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { makeReportFixture } from '../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { CompareCostPage } from './compare-cost-page'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

function ev(overrides: Partial<ProcessEvent> & { id: string; ts: number }): ProcessEvent {
  return {
    v: 1,
    run_id: 'r1',
    session_id: 's1',
    task_id: 't1',
    case: 'demo-shop',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: ['src/app.ts'],
    actor: { kind: 'main', model: 'claude-sonnet-5-5', agent_type: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 1000,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...overrides,
  }
}

function makeCostEvents(): ProcessEvent[] {
  const t0 = 1_700_000_000_000
  return [
    ev({ id: 'c1', ts: t0, stage: 'Explore', event_type: 'model_turn', raw_tool: '', actor: { kind: 'main', model: 'claude-opus-5-5', agent_type: 'main' }, duration_ms: 60_000, tokens: { input: 100, output: 50_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'c2', ts: t0 + 1, stage: 'Build', event_type: 'tool_call', raw_tool: 'Edit', actor: { kind: 'main', model: 'claude-sonnet-5-5', agent_type: 'implementer' }, duration_ms: 30_000, tokens: { input: 100, output: 20_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'c3', ts: t0 + 2, stage: 'Test', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', actor: { kind: 'agent', model: 'claude-haiku-5-5', agent_type: 'verifier' }, duration_ms: 10_000, tokens: { input: 100, output: 5_000, cache_read: 0, cache_write: 0 } }),
  ]
}

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

function registry() {
  return DefaultPages.create().register('compare', 'cost', CompareCostPage.render)
}

function renderAt(hash: string, overrides = {}) {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const data = makeReportFixture(overrides)
  ReportShell.render(root as unknown as HTMLElement, data, registry())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  store = new Map()
  const doc = new FakeDocument(['app'])
  const docEl = new FakeNode('html')
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = docEl
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  g.location = { hash: '#compare/cost' }
  g.window = { onkeydown: null, onhashchange: null }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('CompareCostPage', () => {
  test('renders board 21 headline, subtitle, 4 dimension tabs, headers, and longest-first sorting', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    const text = root.textContent
    expect(text).toContain('Where the calls, tokens and time went')
    expect(text).toContain('Totals for the sessions and filters chosen above. Longest first.')
    expect(text).toContain('By activity')
    expect(text).toContain('By stage')
    expect(text).toContain('By agent type')
    expect(text).toContain('By model')
    const headers = all(root, (n) => n.nodeName === 'th').map((h) => h.textContent)
    expect(headers).toEqual(['ACTIVITY', 'CALLS', 'OUTPUT TOKENS', 'TIME', 'SHARE OF TIME'])

    const rows = all(root, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined)
    const times = rows.map((r) => Number(r.attributes['data-ms']))
    expect(times).toEqual([60_000, 30_000, 10_000])
    const shares = rows.map((r) => Number(r.attributes['data-share']))
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('switching between all 4 dimension tabs updates header and sorts longest-first', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })

    all(root, (n) => n.attributes['data-control'] === 'cost:stage')[0].dispatch('click')
    expect(all(root, (n) => n.nodeName === 'th')[0].textContent).toBe('STAGE')
    expect(all(root, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined).map((r) => r.children[0].textContent)).toEqual(['Explore', 'Build', 'Test'])

    all(root, (n) => n.attributes['data-control'] === 'cost:agent_type')[0].dispatch('click')
    expect(all(root, (n) => n.nodeName === 'th')[0].textContent).toBe('AGENT TYPE')
    expect(all(root, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined).map((r) => r.children[0].textContent)).toEqual(['main', 'implementer', 'verifier'])

    all(root, (n) => n.attributes['data-control'] === 'cost:model')[0].dispatch('click')
    expect(all(root, (n) => n.nodeName === 'th')[0].textContent).toBe('MODEL')
    expect(all(root, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined).map((r) => r.children[0].textContent)).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'])
  })

  test('zero total duration renders 0% share with no NaN%', () => {
    const events = [ev({ id: 'z1', ts: 1, duration_ms: 0 })]
    const root = renderAt('#compare/cost', { events })
    expect(root.textContent).toContain('0%')
    expect(root.textContent).not.toContain('NaN%')
  })

  test('By model hides zero-usage unknown and synthetic rows when a named model exists', () => {
    const events = [
      ev({ id: 'm1', ts: 1, event_type: 'model_turn', raw_tool: '', actor: { kind: 'main', model: 'claude-sonnet-5-5' }, duration_ms: 10_000, tokens: { input: 50, output: 1000, cache_read: 0, cache_write: 0 } }),
      ev({ id: 'm2', ts: 2, event_type: 'tool_call', raw_tool: 'Read', actor: { kind: 'main' }, duration_ms: 0 }),
      ev({ id: 'm3', ts: 3, event_type: 'model_turn', raw_tool: '', actor: { kind: 'main', model: '<synthetic>' }, duration_ms: 0 }),
    ]
    const root = renderAt('#compare/cost', { events })
    all(root, (n) => n.attributes['data-control'] === 'cost:model')[0].dispatch('click')
    const rows = all(root, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined)
    expect(rows.map((r) => r.children[0].textContent)).toEqual(['claude-sonnet-5-5'])
    expect(rows.map((r) => r.attributes['data-share'])).toEqual(['100'])
    expect(root.textContent).not.toContain('unknown')
    expect(root.textContent).not.toContain('<synthetic>')
    expect(root.textContent).toContain('2 events without a recorded model name are not shown as a separate row.')
  })

  test('By model labels untagged rows Not recorded when they have real usage or are the only row', () => {
    const onlyUntagged = [ev({ id: 'u1', ts: 1, actor: { kind: 'main' }, duration_ms: 5000 })]
    const root1 = renderAt('#compare/cost', { events: onlyUntagged })
    all(root1, (n) => n.attributes['data-control'] === 'cost:model')[0].dispatch('click')
    const rows1 = all(root1, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined)
    expect(rows1.map((r) => r.children[0].textContent)).toEqual(['Not recorded'])
    expect(root1.textContent).not.toContain('unknown')
    expect(root1.textContent).toContain('Model names were not recorded for these events.')

    const mixedWithUsage = [
      ev({ id: 'm1', ts: 1, actor: { kind: 'main', model: 'claude-sonnet-5-5' }, duration_ms: 7000 }),
      ev({ id: 'm2', ts: 2, actor: { kind: 'main' }, duration_ms: 3000 }),
    ]
    const root2 = renderAt('#compare/cost', { events: mixedWithUsage })
    all(root2, (n) => n.attributes['data-control'] === 'cost:model')[0].dispatch('click')
    const rows2 = all(root2, (n) => n.nodeName === 'tr' && n.attributes['data-ms'] !== undefined)
    expect(rows2.map((r) => r.children[0].textContent)).toEqual(['claude-sonnet-5-5', 'Not recorded'])
    expect(root2.textContent).not.toContain('unknown')
  })

  test('shows clean empty state when zero events match filters', () => {
    const host = (g.document as FakeDocument).createElement('div')
    const data = makeReportFixture({ events: makeCostEvents() })
    CompareCostPage.render(host as unknown as HTMLElement, {
      data,
      events: [],
      route: { tab: 'compare', section: 'cost' },
      state: { sessions: [], filter: {}, period: '30d', taskType: null, scoringMode: 'auto', openMenu: null, searchQuery: '', sessionsTab: 'sessions', flowMode: 'loops', on() {}, clearListeners() {}, set() {} } as never,
      navigate() {},
      rerender() {},
    })
    expect(host.textContent).toContain('No events match these filters.')
  })

  test('renders hostile HTML in model, stage, and agent_type as literal text only', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const events = [ev({ id: 'h1', ts: 1, stage: hostile, actor: { kind: 'main', model: hostile, agent_type: hostile }, duration_ms: 5000 })]
    const root = renderAt('#compare/cost', { events })
    for (const dim of ['stage', 'agent_type', 'model']) {
      all(root, (n) => n.attributes['data-control'] === `cost:${dim}`)[0].dispatch('click')
      expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
      expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
      expect(root.textContent).toContain(hostile)
    }
  })
})
