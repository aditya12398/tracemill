import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { FactWords } from './words/fact-words'
import { COST_STYLE } from './styles/cost-style'
import { COST_V093_WORDS } from './words/cost-v093-words'

import type { ProcessEvent } from '../../../hooks/process/event'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { makeReportFixture } from '../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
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

const at = (day: number, hour = 10): number => new Date(2026, 11, day, hour).getTime()

/** three calendar days, day 2 empty */
function makeCostEvents(): ProcessEvent[] {
  return [
    ev({ id: 'c1', ts: at(1), stage: 'Explore', event_type: 'model_turn', raw_tool: '', actor: { kind: 'main', model: 'claude-opus-5-5', agent_type: 'main' }, duration_ms: 60_000, tokens: { input: 100, output: 50_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'c2', ts: at(1, 12), stage: 'Build', event_type: 'tool_call', raw_tool: 'Edit', actor: { kind: 'main', model: 'claude-sonnet-5-5', agent_type: 'implementer' }, duration_ms: 30_000, tokens: { input: 100, output: 20_000, cache_read: 0, cache_write: 0 } }),
    ev({ id: 'c3', ts: at(3), stage: 'Test', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', actor: { kind: 'agent', model: 'claude-haiku-5-5', agent_type: 'verifier' }, duration_ms: 10_000, tokens: { input: 100, output: 5_000, cache_read: 0, cache_write: 0 } }),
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
  test('renders an SVG day strip with one bar group per day, the table view and the next link', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    const svg = all(root, (n) => n.nodeName === 'svg')
    expect(svg.length).toBeGreaterThan(0)
    const days = all(root, (n) => n.attributes.class === 'tm-cost-day')
    expect(days.length).toBe(3)
    expect(root.textContent).toContain('Time by day')
    expect(root.textContent).toContain('Show as a table')
    expect(root.textContent).toContain('Did a change help?')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('the headline contains a percentage', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    const headline = all(root, (n) => n.attributes.class === 'tm-answer-h')[0]
    expect(headline.textContent).toContain('%')
    // two short clauses, each naming its base once
    expect(headline.textContent).toMatch(/^Waiting for you: \d+% of logged time\. Agent thinking: \d+%\./)
  })

  test('with no cost mode there is no Costly steps list, and the page still renders', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    expect(root.textContent).not.toContain('Costly steps')
    expect(all(root, (n) => n.attributes.class === 'tm-answer-h').length).toBe(1)
  })

  test('no events gives the designed empty state', () => {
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
    expect(host.textContent).toContain('No sessions in this range.')
  })

  test('switching the By control re-sorts the ranked list, longest first', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    all(root, (n) => n.attributes['data-control'] === 'cost-by:stage')[0].dispatch('click')
    const rows = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-row'))
    expect(rows.map((r) => r.children[0].textContent)).toEqual(['Explore', 'Build', 'Test'])
  })

  test('zero total time renders 0% with no NaN%', () => {
    const root = renderAt('#compare/cost', { events: [ev({ id: 'z1', ts: at(1), duration_ms: 0 })] })
    expect(root.textContent).not.toContain('NaN%')
    expect(root.textContent).toContain('0%')
  })

  test('renders hostile HTML in stage, agent type and model as literal text only', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const events = [ev({ id: 'h1', ts: at(1), stage: hostile, actor: { kind: 'main', model: hostile, agent_type: hostile }, duration_ms: 5000 })]
    const root = renderAt('#compare/cost', { events })
    for (const by of ['stage', 'agent', 'model']) {
      all(root, (n) => n.attributes['data-control'] === `cost-by:${by}`)[0].dispatch('click')
      expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
      expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
      expect(root.textContent).toContain(hostile)
    }
  })

  test('By model hides zero-usage unknown and synthetic rows when a named model exists', () => {
    const events = [
      ev({ id: 'm1', ts: at(1), event_type: 'model_turn', raw_tool: '', actor: { kind: 'main', model: 'claude-sonnet-5-5' }, duration_ms: 10_000, tokens: { input: 50, output: 1000, cache_read: 0, cache_write: 0 } }),
      ev({ id: 'm2', ts: at(1, 11), event_type: 'tool_call', raw_tool: 'Read', actor: { kind: 'main' }, duration_ms: 0 }),
      ev({ id: 'm3', ts: at(1, 12), event_type: 'model_turn', raw_tool: '', actor: { kind: 'main', model: '<synthetic>' }, duration_ms: 0 }),
    ]
    const root = renderAt('#compare/cost', { events })
    all(root, (n) => n.attributes['data-control'] === 'cost-by:model')[0].dispatch('click')
    const rows = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-row'))
    expect(rows.map((r) => r.children[0].textContent)).toEqual(['claude-sonnet-5-5'])
    expect(root.textContent).not.toContain('unknown')
    expect(root.textContent).not.toContain('<synthetic>')
    expect(root.textContent).toContain('2 events without a recorded model name are not shown as a separate row.')
  })

  test('By model labels untagged rows Not recorded when they are the only rows', () => {
    const root = renderAt('#compare/cost', { events: [ev({ id: 'u1', ts: at(1), actor: { kind: 'main' }, duration_ms: 5000 })] })
    all(root, (n) => n.attributes['data-control'] === 'cost-by:model')[0].dispatch('click')
    const rows = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-row'))
    expect(rows.map((r) => r.children[0].textContent)).toEqual(['Not recorded'])
    expect(root.textContent).toContain('Model names were not recorded for these events.')
  })

  test('By model keeps an unrecorded row with real usage beside a named model, labelled Not recorded (restored coverage)', () => {
    const events = [
      ev({ id: 'm1', ts: at(1), actor: { kind: 'main', model: 'claude-sonnet-5-5' }, duration_ms: 7000 }),
      ev({ id: 'm2', ts: at(1, 11), actor: { kind: 'main' }, duration_ms: 3000 }),
    ]
    const root = renderAt('#compare/cost', { events })
    all(root, (n) => n.attributes['data-control'] === 'cost-by:model')[0].dispatch('click')
    const rows = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-row'))
    expect(rows.map((r) => r.children[0].textContent)).toEqual(['claude-sonnet-5-5', 'Not recorded'])
    expect(root.textContent).not.toContain('unknown')
  })

  test('every By view sorts longest first and its shares add up to 100 (restored coverage)', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    const expected: Record<string, string[]> = {
      stage: ['Explore', 'Build', 'Test'],
      agent: ['main', 'implementer', 'verifier'],
      model: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    }
    for (const by of ['activity', 'stage', 'agent', 'model']) {
      all(root, (n) => n.attributes['data-control'] === `cost-by:${by}`)[0].dispatch('click')
      const rows = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-row'))
      if (expected[by]) expect(rows.map((r) => r.children[0].textContent)).toEqual(expected[by])
      const shares = rows.map((r) => Number(r.children[3].textContent.replace('%', '')))
      expect(shares.reduce((x, y) => x + y, 0)).toBe(100)
    }
  })

  test('custom mapping from the report config renames activities on the page', () => {
    const config: ProcessConfig = {
      ...DEFAULT_CONFIG,
      mapping: [{ tool: 'Edit', group: 'Writing code', step: 'edit' }, ...DEFAULT_CONFIG.mapping],
    }
    const root = renderAt('#compare/cost', { config, events: [ev({ id: 'x', ts: at(1), raw_tool: 'Edit', duration_ms: 4000 })] })
    const names = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-name')).map((n) => n.textContent)
    expect(names).toContain('Writing code: edit')
  })

  test('below 5 finished tasks shows the real per-task number with the fewer-than-5 note', () => {
    const events = [1, 2].flatMap((i) => [
      ev({ id: `s${i}-e`, ts: at(1), session_id: `s${i}`, task_id: 't', raw_tool: 'Edit', tokens: { input: 0, output: 1000, cache_read: 0, cache_write: 0 } }),
      ev({ id: `s${i}-c`, ts: at(1, 11), session_id: `s${i}`, task_id: 't', event_type: 'commit', raw_tool: '', commit_sha: 'abc' }),
    ])
    const root = renderAt('#compare/cost', { events })
    // says what it divides: all output tokens over all tasks
    expect(root.textContent).toContain('Cost per task: 1,000 output tokens, all output tokens divided by all 2 tasks (fewer than 5 finished tasks)')
    expect(root.textContent).not.toContain('Based on')
  })

  test('5 or more finished tasks shows the cost per finished task panel', () => {
    const events = [1, 2, 3, 4, 5].flatMap((i) => [
      ev({ id: `f${i}-e`, ts: at(1), session_id: `f${i}`, task_id: 't', raw_tool: 'Edit', tokens: { input: 0, output: 2000, cache_read: 0, cache_write: 0 } }),
      ev({ id: `f${i}-c`, ts: at(1, 11), session_id: `f${i}`, task_id: 't', event_type: 'commit', raw_tool: '', commit_sha: 'abc' }),
    ])
    const root = renderAt('#compare/cost', { events })
    expect(root.textContent).toContain('2,000 output tokens')
    // the definition of finished is named, the score's rule, and the 5 says what it is for
    // says what it divides: every output token, unfinished tasks' too, over the finished tasks
    expect(root.textContent).toContain('All output tokens, unfinished tasks included, divided by the 5 finished tasks.')
    expect(root.textContent).toContain('All output tokens divided by finished tasks: 2,000 for each finished task.')
    expect(root.textContent).not.toContain('Each finished task cost')
    expect(root.textContent).toContain("Based on 5 finished tasks. Finished: the task ended in a commit, or a test passed after its last failure, and you did not correct it. With fewer than 5 finished tasks this figure is not shown.")
  })

  test('the total names what it holds: logged time with waiting for you, and the pauses with nothing logged are said apart', () => {
    const events = [
      ev({ id: 'a', ts: at(1), duration_ms: 60_000 }),
      // 10 minutes pass with nothing logged
      ev({ id: 'b', ts: at(1) + 60_000 + 600_000, duration_ms: 60_000 }),
    ]
    const root = renderAt('#compare/cost', { events })
    const text = root.textContent
    expect(text).not.toContain('agent time')
    expect(text).not.toContain('without the pauses')
    expect(text).toContain('2m 0s of logged time over 1 day, waiting for you included.')
    expect(text).toContain('Another 10m 0s passed between steps with nothing logged; no share counts it.')
  })

  test('the time list says its shares are of all logged time, waiting included', () => {
    const root = renderAt('#compare/cost', { events: makeCostEvents() })
    expect(root.textContent).toContain('Shares are of all logged time, waiting for you included.')
  })

  test('the day chart has a y axis from 0 to its tallest day, and names the busiest day under its bar', () => {
    const root = renderAt('#compare/cost')
    const axis = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-yaxis')).map((n) => n.textContent)
    expect(axis).toContain('0')
    expect(axis.length).toBe(2)
    const busiestText = all(root, (n) => (n.attributes.class ?? '').includes('tm-cost-busiest'))[0]!.textContent
    const day = /Busiest day: (\d+ \w+),/.exec(busiestText)![1]
    const xLabels = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-axis')).map((n) => n.textContent)
    expect(xLabels).toContain(day)
  })

  test('with room for them, every day on the chart has its date under it', () => {
    const root = renderAt('#compare/cost')
    const bars = all(root, (n) => n.nodeName.toLowerCase() === 'g' && (n.attributes.class ?? '').includes('tm-cost-day')).length
    const xLabels = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-axis') && !(n.attributes.class ?? '').includes('tm-cost-yaxis'))
    expect(bars).toBeGreaterThan(3)
    expect(xLabels.length).toBe(bars)
  })

  test('a day with no sessions says so, not 0ms', () => {
    const root = renderAt('#compare/cost')
    expect(root.textContent).not.toContain('0ms')
    expect(root.textContent).toContain('no sessions')
  })
})

describe('CompareCostPage: one name for thinking, and bars that line up', () => {
  test('the activity row, the legend and the day table all say Agent thinking', () => {
    const root = renderAt('#compare/cost', { events: [ev({ id: 'm', ts: at(1), event_type: 'model_turn', raw_tool: '', duration_ms: 5000 })] })
    const names = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-cost-name')).map((n) => n.textContent)
    expect(names).toContain('Agent thinking')
    expect(names).not.toContain('Think')
    expect(COST_V093_WORDS.legend.thinking).toBe('Agent thinking')
    expect(COST_V093_WORDS.dayHeaders[1]).toBe('Agent thinking')
  })
  test('every row has the same column widths, so the bars start and end at one place', () => {
    const rule = COST_STYLE.split('\n').find((l) => l.startsWith('.tm-cost-row {'))!
    const columns = /grid-template-columns:([^;]+);/.exec(rule)![1]
    // a column sized by its own content ("auto") differs per row, since each row is its own grid
    expect(columns).not.toMatch(/\bauto\b|max-content|min-content/)
  })

  test('tokens the logs do not hold are not measured, never 0; the rule for finished is said', () => {
    const tasks = (output: number) => [1, 2, 3, 4, 5].flatMap((i) => [1, 2, 3].map((n) =>
      ev({ id: `n${i}-${n}`, ts: at(1), session_id: `n${i}`, task_id: 't', raw_tool: 'Read', tokens: { input: 0, output, cache_read: 0, cache_write: 0 } })))
    const none = renderAt('#compare/cost', { events: tasks(0) }).textContent
    expect(none).toContain('Not measured: the logs hold no token counts for this period.')
    expect(none).not.toContain('cost 0 output tokens')
    expect(none).not.toContain('Shown from 5.')
    expect(renderAt('#compare/cost', { events: tasks(10) }).textContent).toContain(`Finished: ${FactWords.FINISHED_RULE}`) // the requirement changed: one finished rule on every page
  })

  test('output by activity is not measured when no tokens were logged', () => {
    const root = renderAt('#compare/cost', { events: [ev({ id: 'z', ts: at(1) })] })
    all(root, (n) => n.attributes['data-control'] === 'cost-measure:output')[0].dispatch('click')
    expect(all(root, (n) => n.attributes.class === 'tm-cost-num')).toHaveLength(0)
    expect(root.textContent.split('Not measured: the logs hold no token counts for this period.').length).toBeGreaterThan(2)
  })

  test('a day is a UTC day, as on the other pages', () => {
    const root = renderAt('#compare/cost', { events: [ev({ id: 'u', ts: Date.UTC(2026, 11, 2, 23, 30), duration_ms: 4000 })] })
    expect(root.textContent).toContain('2 Dec')
    expect(root.textContent).not.toContain('3 Dec')
  })
})
