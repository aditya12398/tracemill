import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { makeReportFixture } from '../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { CompareRunsPage } from './compare-runs-page'
import { RUNS_STYLE } from './styles/runs-style'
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

/** `count` tasks in one run and session, each with a build and a test, each task its own task_id */
function makeTasks(runId: string, sessionId: string, count: number, t0: number): ProcessEvent[] {
  const out: ProcessEvent[] = []
  for (let i = 0; i < count; i++) {
    const at = t0 + i * 600_000
    out.push(ev({ id: `${runId}-${i}-build`, ts: at, run_id: runId, session_id: sessionId, task_id: `${runId}-task-${i}`, stage: 'Build' }))
    out.push(ev({ id: `${runId}-${i}-test`, ts: at + 60_000, run_id: runId, session_id: sessionId, task_id: `${runId}-task-${i}`, stage: 'Test', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test' }))
  }
  return out
}

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const hasClass = (n: FakeNode, name: string): boolean => (n.attributes.class ?? '').split(' ').includes(name)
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
  test('opens with the question and the rows, and keeps the stage table in the side panel', () => {
    const events = makeTwoRunEvents()
    const overrides = {
      events,
      config: { ...DEFAULT_CONFIG, stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Ship'] },
      sessionBranches: { s1: 'feature/checkout', s2: 'fix/rounding' },
    }
    const root = renderAt('#compare/runs', overrides)
    const text = root.textContent
    // two sessions with no recorded change between them: not asked as a before and after
    expect(text).toContain('How do these two stretches of work compare?')
    expect(text).not.toContain('Did this change make things better?')
    expect(text).toContain('Compare by')
    expect(text).toContain('What each row means')
    expect(text).not.toContain('Time A')

    const open = renderAt('#compare/runs?more=compare-rows', overrides)
    expect(open.textContent).toContain('No change is recorded between these sides')
    expect(open.textContent).toContain('Where the difference is')
    expect(open.textContent).toContain('Exact figures: time, output and repeated failing steps for A and B by stage')
    const tableHeaders = all(open, (n) => n.nodeName === 'th').map((h) => h.textContent)
    expect(tableHeaders).toContain('Stage')
    expect(tableHeaders).toContain('Time A')
    expect(tableHeaders).toContain('Time, A over B')
    expect(OldTabScan.find(serialize(open))).toEqual([])
  })

  test('stage table shows a dash and never NaN for stages in only one run', () => {
    const events = makeTwoRunEvents()
    const root = renderAt('#compare/runs?more=compare-rows', {
      events,
      config: { ...DEFAULT_CONFIG, stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Ship'] },
      sessionBranches: { s1: 'feature/checkout', s2: 'fix/rounding' },
    })
    const text = root.textContent
    expect(text).toContain('—')
    expect(text).not.toContain('NaN%')
    expect(text).not.toContain('NaN')
  })

  test('a stage with no output tokens logged in it says not measured, not 0 (tokens are logged on replies, not on steps)', () => {
    const events = makeTwoRunEvents().map((e) => (e.stage === 'Test' ? { ...e, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 } } : e))
    const root = renderAt('#compare/runs?more=compare-rows', { events, config: { ...DEFAULT_CONFIG, stageOrder: ['Explore', 'Plan', 'Build', 'Test', 'Ship'] }, sessionBranches: { s1: 'a', s2: 'b' } })
    const row = all(root, (n) => n.nodeName === 'tr').find((r) => r.children[0]?.textContent === 'Test')!
    const cells = row.children.map((c) => c.textContent)
    expect(cells[4]).toBe('not measured')
    expect(cells[5]).toBe('not measured')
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
    expect(root.textContent).toContain('Pick a second session or run npx tracemill@beta view demo-shop --compare <other> to compare two runs.')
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
    const root = renderAt('#compare/runs?more=compare-rows', { events, sessionBranches: { s1: hostile, s2: 'safe' } })
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('with 6 and 6 tasks: nine rows in two groups, a headline count, and two tabs on the right', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [...makeTasks('run-a', 's1', 6, t0), ...makeTasks('run-b', 's2', 6, t0 + 86_400_000)]
    const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined })
    expect(all(root, (n) => hasClass(n, 'tm-cmp-row')).length).toBe(9)
    expect(all(root, (n) => hasClass(n, 'tm-cmp-group')).map((n) => n.textContent)).toEqual(['Should go down', 'Should go up'])
    expect(all(root, (n) => hasClass(n, 'tm-cmp-tally'))[0]!.textContent).toMatch(/^\d+ better · \d+ worse · \d+ no clear change · \d+ not measured/)
    expect(all(root, (n) => hasClass(n, 'tm-cmp-tab')).map((n) => n.textContent)).toEqual(['Per task', 'Score against tokens'])
    expect(root.textContent).toContain('6 tasks against 6, and no change was recorded between them.')
    expect(root.textContent).not.toContain('Too early to call.')
    // the default row is tokens: one dot per task on each side
    expect(all(root, (n) => n.nodeName === 'circle' && hasClass(n, 'tm-cmp-dot')).length).toBe(12)
  })

  test('a better bar sits in the right half, a worse one in the left, and a thin row is drawn faint', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    // B writes half the tokens (better, on 24 tool calls) and needs one correction in A only
    const events = [
      ...makeTasks('run-a', 's1', 6, t0),
      ...makeTasks('run-b', 's2', 6, t0 + 86_400_000).map((e) => ({ ...e, tokens: { ...e.tokens, output: 500 } })),
    ]
    const session = (raw: number): never => ({ composite: 90, axes: [{ axis: 'autonomy', raw, score: 50 }] }) as never
    const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined, scoresByScope: { session: { s1: session(25), s2: session(10) }, week: {} } })
    const rowOf = (id: string): FakeNode => all(root, (n) => n.attributes['data-row'] === id)[0]!
    const bars = (id: string, half: string): number =>
      all(rowOf(id), (n) => hasClass(n, 'tm-cmp-half') && hasClass(n, half)).flatMap((h) => all(h, (n) => hasClass(n, 'tm-cmp-bar'))).length
    expect([bars('output', 'better'), bars('output', 'worse')]).toEqual([1, 0])
    expect([bars('autonomy', 'better'), bars('autonomy', 'worse')]).toEqual([0, 1])
    // no step-ins were logged, so the autonomy change rests on nothing
    expect(hasClass(rowOf('autonomy'), 'thin')).toBe(true)
    expect(hasClass(rowOf('output'), 'thin')).toBe(false)
    expect(RUNS_STYLE).toContain('.tm-cmp-row.thin .tm-cmp-bar { opacity:')
  })

  test('the default pair is the previous session against the latest one', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [...makeTasks('r1', 's-old', 6, t0), ...makeTasks('r2', 's-prev', 6, t0 + 86_400_000), ...makeTasks('r3', 's-last', 6, t0 + 2 * 86_400_000)]
    const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined })
    const picked = (control: string): string => all(root, (n) => n.attributes['data-control'] === control)[0]!.value
    expect([picked('run-a'), picked('run-b')]).toEqual(['session:s-prev', 'session:s-last'])
  })

  test('the default pair skips sessions too small to call, and falls back to the latest two', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const day = 86_400_000
    const picked = (sizes: number[]): string[] => {
      const events = sizes.flatMap((n, i) => makeTasks(`r${i}`, `s${i}`, n, t0 + i * day))
      const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined })
      return ['run-a', 'run-b'].map((c) => all(root, (n) => n.attributes['data-control'] === c)[0]!.value)
    }
    expect(picked([5, 6, 2, 5, 4])).toEqual(['session:s1', 'session:s3'])
    expect(picked([6, 3, 4])).toEqual(['session:s1', 'session:s2'])
  })

  test('the too-early table says how many tasks each average is over', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [...makeTasks('r1', 's1', 3, t0), ...makeTasks('r2', 's2', 2, t0 + 86_400_000).map((e) => (e.task_id === 'r2-task-0' ? { ...e, tokens: { ...e.tokens, output: 0 } } : e))]
    const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined })
    const titles = all(root, (n) => n.nodeName.toLowerCase() === 'td' && n.attributes.title !== undefined).map((n) => n.attributes.title)
    expect(titles).toContain('over 3 measured tasks')
    expect(titles).toContain('over 1 measured task')
    expect(titles.length).toBe(6)
  })

  test('a side’s average is over its measured tasks only, and the value says how many', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    // one of B's six tasks logged no output tokens
    const events = [
      ...makeTasks('r1', 's1', 6, t0),
      ...makeTasks('r2', 's2', 6, t0 + 86_400_000).map((e) => (e.task_id === 'r2-task-0' ? { ...e, tokens: { ...e.tokens, output: 0 } } : e)),
    ]
    const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined })
    const output = all(root, (n) => n.attributes['data-row'] === 'output')[0]!
    const a = all(output, (n) => hasClass(n, 'tm-cmp-a'))[0]!
    const b = all(output, (n) => hasClass(n, 'tm-cmp-b'))[0]!
    expect([a.textContent, b.textContent]).toEqual(['2,000', '2,000'])
    expect([a.attributes.title, b.attributes.title]).toEqual(['over 6 measured tasks', 'over 5 measured tasks'])
  })

  test('picking a row redraws the right pane, and the score tab has one dot per scored session', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [...makeTasks('run-a', 's1', 6, t0), ...makeTasks('run-b', 's2', 6, t0 + 86_400_000)]
    const session = { composite: 90, axes: [] } as never
    const root = renderAt('#compare/runs', { events, sessionBranches: {}, other: undefined, scoresByScope: { session: { s1: session, s2: session }, week: {} }, usualScore: null })
    all(root, (n) => n.attributes['data-row'] === 'finish')[0]!.dispatch('click')
    expect(root.textContent).toContain('so there is no value per task to plot.')
    expect(all(root, (n) => n.nodeName === 'circle').length).toBe(0)
    all(root, (n) => n.attributes['data-tab'] === 'score')[0]!.dispatch('click')
    expect(all(root, (n) => n.nodeName === 'circle').length).toBe(2)
  })

  test('with 3 and 2 tasks, too early to call renders and no dumbbell row', () => {
    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0)
    const events = [...makeTasks('run-a', 's1', 3, t0), ...makeTasks('run-b', 's2', 2, t0 + 86_400_000)]
    const root = renderAt('#compare/runs', { events, sessionBranches: {} })
    expect(root.textContent).toContain('Too early to call.')
    expect(root.textContent).toContain('A has 3 tasks and B has 2. Each side needs 5.')
    expect(all(root, (n) => hasClass(n, 'tm-cmp-row')).length).toBe(0)
  })

  test('links to the old setups page', () => {
    const root = renderAt('#compare/runs', { events: makeTwoRunEvents(), sessionBranches: {} })
    const links = all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#compare/setups')
    expect(links.length).toBeGreaterThan(0)
  })

  test('the link to Mistakes is named after the page it opens', () => {
    const root = renderAt('#compare/runs', { events: makeTwoRunEvents(), sessionBranches: {} })
    const links = all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#problems/mistakes' && !hasClass(n, 'tm-tab') && !hasClass(n, 'tm-section-link'))
    expect(links.map((n) => n.textContent)).toEqual(['Mistakes ›'])
  })

  test('Compare by shows Week', () => {
    const root = renderAt('#compare/runs', { events: makeTwoRunEvents(), sessionBranches: {} })
    expect(root.textContent).toContain('Week')
  })

  test('Compare by Session lists sessions by name, or by the start of its id when unnamed; branches only under Branch', () => {
    const root = renderAt('#compare/runs', {
      events: makeTwoRunEvents(),
      sessionBranches: { s1: 'feature/checkout', s2: 'fix/rounding' },
      sessionNames: { s1: 'Add checkout' },
    })
    const selA = all(root, (n) => n.attributes['data-control'] === 'run-a')[0]
    const options = all(selA, (n) => n.nodeName.toLowerCase() === 'option').map((o) => o.textContent)
    expect(options).toEqual(['Add checkout (1 task)', 'Session s2 (1 task)'])
    expect(selA.textContent).not.toContain('feature/checkout')
  })

  test('a picker cuts a long name with an ellipsis and keeps it off the arrow', () => {
    const rule = /\.tm-cmp-select \{([^}]*)\}/.exec(RUNS_STYLE)![1]!
    for (const part of ['overflow: hidden', 'text-overflow: ellipsis', 'white-space: nowrap', 'padding: 0 22px 0 0']) expect(rule).toContain(part)
  })

  test('picking the same side for A and B shows Pick two different sides.', () => {
    const root = renderAt('#compare/runs', { events: makeTwoRunEvents(), sessionBranches: {} })
    const selB = all(root, (n) => n.attributes['data-control'] === 'run-b')[0]
    // requirement change (twin): sides are sessions, so B is set to A's session
    selB.value = all(root, (n) => n.attributes['data-control'] === 'run-a')[0].value
    selB.dispatch('change')
    expect(root.textContent).toContain('Pick two different sides.')
  })

  test('too early to call: the colour key is not shown, since nothing is coloured', () => {
    // requirement change (twin): sides default to the first two sessions, which have enough tasks,
    // so this picks two sessions of 4 tasks each to reach the too-early state
    const root = renderAt('#compare/runs')
    const pickSide = (control: string, label: string): void => {
      const sel = all(root, (n) => n.attributes['data-control'] === control)[0]
      const opt = all(sel, (n) => n.nodeName.toLowerCase() === 'option' && n.textContent.startsWith(label))[0]
      sel.value = opt.attributes.value
      sel.dispatch('change')
    }
    pickSide('run-a', 'Fix rounding in totals')
    pickSide('run-b', 'Webhook retries and API')
    expect(root.textContent).toContain('Too early to call')
    expect(root.textContent).not.toContain('Green: B is better')
    // with no recorded change there is never a verdict, so the page does not promise one later
    expect(root.textContent).not.toContain('Better and worse are marked')
    expect(root.textContent).toContain('no change was recorded between them')
  })
})
