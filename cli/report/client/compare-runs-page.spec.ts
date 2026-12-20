import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { makeReportFixture } from '../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { CompareRunsPage } from './compare-runs-page'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

function ev(overrides: Partial<ProcessEvent> & { id: string; ts: number; run_id: string; session_id: string; stage: string }): ProcessEvent {
  return {
    v: 1,
    task_id: 't1',
    case: 'demo-shop',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: ['src/a.ts'],
    actor: { kind: 'main', model: 'claude-sonnet-5-5' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 500, output: 1000, cache_read: 0, cache_write: 0 },
    duration_ms: 1000,
    commit_sha: '',
    source: 'live',
    approximate: false,
    ...overrides,
  }
}

function makeTwoRunEvents(): ProcessEvent[] {
  const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
  const t1 = Date.UTC(2026, 11, 12, 9, 0, 0)
  return [
    // Run A has Explore, Plan (only in A), Build, Test
    ev({ id: 'a1', ts: t0, run_id: 'run-a', session_id: 's1', stage: 'Explore', tokens: { input: 100, output: 10_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'a2', ts: t0 + 60_000, run_id: 'run-a', session_id: 's1', stage: 'Plan', tokens: { input: 100, output: 12_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'a3', ts: t0 + 180_000, run_id: 'run-a', session_id: 's1', stage: 'Build', tokens: { input: 100, output: 20_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'a4', ts: t0 + 300_000, run_id: 'run-a', session_id: 's1', stage: 'Test', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', tokens: { input: 100, output: 8_000, cache_read: 0, cache_write: 0 } }),
    // Run B has Explore, Build, Test, Ship (only in B)
    ev({ id: 'b1', ts: t1, run_id: 'run-b', session_id: 's2', stage: 'Explore', tokens: { input: 100, output: 5_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'b2', ts: t1 + 30_000, run_id: 'run-b', session_id: 's2', stage: 'Build', tokens: { input: 100, output: 10_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'b3', ts: t1 + 120_000, run_id: 'run-b', session_id: 's2', stage: 'Test', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', tokens: { input: 100, output: 6_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'b4', ts: t1 + 150_000, run_id: 'run-b', session_id: 's2', stage: 'Ship', tokens: { input: 100, output: 4_000, cache_read: 0, cache_write: 0 } }),
  ]
}

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

function registry() {
  return DefaultPages.create().register('compare', 'runs', CompareRunsPage.render)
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
  g.location = { hash: '#compare/runs' }
  g.window = { onkeydown: null, onhashchange: null }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('CompareRunsPage', () => {
  test('renders board 20 paired metrics, diverging bars, and board 26 exact-figures table at #compare/runs', () => {
    const events = makeTwoRunEvents()
    const root = renderAt('#compare/runs', {
      events,
      config: { ...DEFAULT_CONFIG, stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Ship'] },
      sessionBranches: { s1: 'feature/checkout', s2: 'fix/rounding' },
    })
    const text = root.textContent
    expect(text).toContain('Each pair is A over B; a shorter bar is better. Green: B is lower than A. Red: B is higher.')
    expect(text).toContain('Active time')
    expect(text).toContain('Output tokens')
    expect(text).toContain('Loops')
    expect(text).toContain('Rework rounds')
    expect(text).toContain('Where the difference is')
    expect(text).toContain('Measure')
    expect(text).toContain('◂ A')
    expect(text).toContain('STAGE')
    expect(text).toContain('B ▸')
    expect(text).toContain('B AGAINST A')
    expect(text).toContain('Exact figures: time, output and loops for A and B by stage')

    // Board 26 table headers inside <details>
    const tableHeaders = all(root, (n) => n.nodeName === 'th').map((h) => h.textContent)
    expect(tableHeaders).toEqual(['Stage', 'Time A', 'Time B', 'Change', 'Output A', 'Output B', 'Change', 'Loops A', 'Loops B', 'Time, A over B'])
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('handles only in A and only in B stages with dash and never NaN%', () => {
    const events = makeTwoRunEvents()
    const root = renderAt('#compare/runs', {
      events,
      config: { ...DEFAULT_CONFIG, stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Ship'] },
      sessionBranches: { s1: 'feature/checkout', s2: 'fix/rounding' },
    })
    const text = root.textContent
    expect(text).toContain('only in A')
    expect(text).toContain('only in B')
    expect(text).toContain('not done')
    expect(text).toContain('—')
    expect(text).not.toContain('NaN%')
    expect(text).not.toContain('NaN')
  })

  test('Measure dropdown switches diverging bars between Active time, Output tokens, and Loops', () => {
    const events = makeTwoRunEvents()
    const root = renderAt('#compare/runs', {
      events,
      config: { ...DEFAULT_CONFIG, stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Ship'] },
      sessionBranches: { s1: 'feature/checkout', s2: 'fix/rounding' },
    })
    const measure = all(root, (n) => n.attributes['data-control'] === 'measure')[0]
    measure.value = 'output'
    measure.dispatch('change')
    expect(root.textContent).toContain('10k')
    expect(root.textContent).toContain('20k')
    expect(root.textContent).not.toContain('NaN')
    measure.value = 'loops'
    measure.dispatch('change')
    expect(root.textContent).toContain('0')
  })

  test('includes data.other runs from --compare as selectable options', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const t1 = Date.UTC(2026, 11, 15, 9, 0, 0)
    const primary = [
      ev({ id: 'p1', ts: t0, run_id: 'r1', session_id: 's1', case: 'app-a', stage: 'Build' }),
      ev({ id: 'p2', ts: t0 + 60_000, run_id: 'r1', session_id: 's1', case: 'app-a', stage: 'Test' }),
    ]
    const other = {
      caseName: 'app-b',
      events: [
        ev({ id: 'o1', ts: t1, run_id: 'r2', session_id: 's9', case: 'app-b', stage: 'Build' }),
        ev({ id: 'o2', ts: t1 + 30_000, run_id: 'r2', session_id: 's9', case: 'app-b', stage: 'Test' }),
      ],
    }
    const root = renderAt('#compare/runs', { events: primary, other, sessionBranches: {} })
    const selectB = all(root, (n) => n.attributes['data-control'] === 'run-b')[0]
    expect(selectB.textContent).toContain('app-b')
    expect(root.textContent).not.toContain('Pick a second session')
  })

  test('shows clean single-session empty state when only 1 session is recorded', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [
      ev({ id: 'only1', ts: t0, run_id: 'r1', session_id: 's1', stage: 'Build' }),
    ]
    const root = renderAt('#compare/runs', { caseName: 'demo-shop', events, other: undefined, sessionBranches: { s1: 'main' } })
    expect(root.textContent).toContain('Pick a second session or run tracemill view demo-shop --compare <other> to compare two runs.')
  })

  test('shows clean empty state when zero events match filters', () => {
    const host = (g.document as FakeDocument).createElement('div')
    const data = makeReportFixture({ events: makeTwoRunEvents(), other: undefined })
    CompareRunsPage.render(host as unknown as HTMLElement, {
      data,
      events: [],
      route: { tab: 'compare', section: 'runs' },
      state: { sessions: [], filter: {}, period: '30d', taskType: null, scoringMode: 'auto', openMenu: null, searchQuery: '', sessionsTab: 'sessions', flowMode: 'loops', on() {}, clearListeners() {}, set() {} } as never,
      navigate() {},
      rerender() {},
    })
    expect(host.textContent).toContain('No events match these filters.')
  })

  test('renders hostile HTML in branch name and stage name as literal text only', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [
      ev({ id: 'h1', ts: t0, run_id: 'r1', session_id: 's1', stage: hostile }),
      ev({ id: 'h2', ts: t0 + 10_000, run_id: 'r2', session_id: 's2', stage: hostile }),
    ]
    const root = renderAt('#compare/runs', { events, sessionBranches: { s1: hostile, s2: 'safe' } })
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })
})
