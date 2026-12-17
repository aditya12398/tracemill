import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { CompareView } from './compare-view'
import type { ViewerData } from './graph-view'
import { Shell, type ShellData } from './shell'
import { ViewState } from './state'
import { STYLE } from './style'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const MIN = 60000
const DAY_A = Date.UTC(2026, 11, 14, 9)
const DAY_B = Date.UTC(2026, 11, 15, 9)

function ev(over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1,
    id: 'e',
    ts: 0,
    run_id: 'r1',
    session_id: 's1',
    task_id: 'T-1',
    case: 'demo-app',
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

interface Step { output?: number; agent?: string }

/** one stage's events, five minutes apart, from `fromMin` into the day */
function block(run: string, day: number, stage: string, fromMin: number, steps: Step[]): ProcessEvent[] {
  return steps.map((s, i) => {
    const spawn = s.agent !== undefined
    return ev({
      id: `${run}-${stage}-${i}`,
      run_id: run,
      stage,
      ts: day + (fromMin + i * 5) * MIN,
      event_type: spawn ? 'agent_spawn' : 'tool_call',
      raw_tool: spawn ? '' : 'Edit',
      agent_id: s.agent,
      tokens: { input: 0, output: s.output ?? 0, cache_read: 0, cache_write: 0 },
    })
  })
}

// run r1 (14 Dec): Backend 10m, Test loop 10m, Zeta (not in the stage order) 5m; output 300
const RUN_A = [
  ...block('r1', DAY_A, 'Backend', 0, [{ output: 100 }, { output: 100 }, { output: 100 }]),
  ...block('r1', DAY_A, 'Test loop', 15, [{}, {}]),
  ...block('r1', DAY_A, 'Zeta', 25, [{}]),
]

// run r2 (15 Dec): Backend 15m with two agents, Test loop 10m, Release 5m; output 200
const RUN_B = [
  ...block('r2', DAY_B, 'Backend', 0, [{ output: 100 }, { output: 100 }, { agent: 'x1' }, { agent: 'x2' }]),
  ...block('r2', DAY_B, 'Test loop', 20, [{}, {}]),
  ...block('r2', DAY_B, 'Release', 30, [{}]),
]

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

const cls = (n: FakeNode): string => n.attributes.class ?? ''
const byClass = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => cls(n).split(' ').includes(name))
const byControl = (root: FakeNode, name: string): FakeNode | undefined => all(root, (n) => n.attributes['data-control'] === name)[0]
const rowsOf = (root: FakeNode): FakeNode[] => all(root, (n) => n.nodeName === 'tr').slice(1)
const cellsOf = (row: FakeNode): FakeNode[] => row.children.filter((c) => c.nodeName === 'td')
const textOf = (n: FakeNode): string => n.textContent

/** renders the view into a fresh node; `redraw` re-renders it when the state changes, as the shell does */
function mountView(events: ProcessEvent[], state: ViewState = new ViewState()): FakeNode {
  const root = new FakeDocument(['app']).createElement('div')
  const view = new CompareView(state, data(events))
  state.on(() => view.render(root as unknown as HTMLElement))
  view.render(root as unknown as HTMLElement)
  return root
}

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown }
let saved: { document?: unknown; location?: unknown; localStorage?: unknown } = {}

beforeEach(() => {
  saved = { document: g.document, location: g.location, localStorage: g.localStorage }
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  }
})

afterEach(() => {
  g.document = saved.document
  g.location = saved.location
  g.localStorage = saved.localStorage
})

describe('run choices', () => {
  test('labels are case and UTC day, sorted by start; only runs with a run_id count', () => {
    const events = [...RUN_B, ...RUN_A, ev({ run_id: '', ts: DAY_A })]
    expect(CompareView.runs(events).map((r) => r.label)).toEqual(['demo-app, 14 Dec', 'demo-app, 15 Dec'])
    expect(CompareView.runs(events).map((r) => r.id)).toEqual(['r1', 'r2'])
  })

  test('two runs on the same day get " (run 2)" and " (run 3)" in start order', () => {
    const c = [
      ...block('r1', DAY_A, 'Backend', 0, [{}]),
      ...block('r2', DAY_A, 'Backend', 60, [{}]),
      ...block('r3', DAY_A, 'Backend', 120, [{}]),
    ]
    expect(CompareView.runs(c).map((r) => r.label)).toEqual([
      'demo-app, 14 Dec',
      'demo-app, 14 Dec (run 2)',
      'demo-app, 14 Dec (run 3)',
    ])
  })
})

describe('two runs', () => {
  const events = [...RUN_A, ...RUN_B]

  test('the default A is the earliest run and B the next one', () => {
    const root = mountView(events)
    expect(byControl(root, 'run-a')?.value).toBe('r1')
    expect(byControl(root, 'run-b')?.value).toBe('r2')
  })

  test('the five summary stats show B with exact values and colour classes', () => {
    const root = mountView(events)
    const stats = byClass(root, 'compare-stat')
    expect(stats.length).toBe(5)
    const [time, output, loops, agents, rework] = stats
    expect(textOf(byClass(time, 'compare-num')[0])).toBe('30m 0s')
    expect(textOf(byClass(time, 'compare-delta')[0])).toBe('+20%')
    expect(byClass(time, 'compare-delta')[0].attributes.class).toContain('bad')
    expect(textOf(byClass(output, 'compare-num')[0])).toBe('200')
    expect(textOf(byClass(output, 'compare-delta')[0])).toBe('-33%')
    expect(byClass(output, 'compare-delta')[0].attributes.class).toContain('good')
    expect(textOf(byClass(loops, 'compare-delta')[0])).toBe('no change')
    expect(byClass(loops, 'compare-delta')[0].attributes.class).toContain('same')
    expect(textOf(byClass(agents, 'compare-num')[0])).toBe('2')
    expect(textOf(byClass(agents, 'compare-delta')[0])).toBe('+2')
    expect(byClass(agents, 'compare-delta')[0].attributes.class).toContain('warn')
    expect(textOf(byClass(rework, 'compare-delta')[0])).toBe('no change')
    expect(textOf(byClass(time, 'compare-label')[0])).toBe('active time')
    expect(textOf(byClass(rework, 'compare-label')[0])).toBe('rework rounds')
  })

  test('table rows follow stage order, unknown stages last, with exact time and change strings', () => {
    const root = mountView(events)
    const rows = rowsOf(root).map((r) => cellsOf(r).map(textOf))
    expect(rows.map((r) => r[0])).toEqual(['Backend', 'Test loop', 'Release', 'Zeta'])
    expect(rows[0].slice(0, 4)).toEqual(['Backend', '10m 0s', '15m 0s', '+50%'])
    expect(rows[0].slice(4, 7)).toEqual(['300', '200', '-33%'])
    expect(rows[1].slice(1, 4)).toEqual(['10m 0s', '10m 0s', 'no change'])
  })

  test('a stage in one run only shows a dash and no change, and no bar for the missing run', () => {
    const root = mountView(events)
    const rows = rowsOf(root)
    const release = cellsOf(rows[2]).map(textOf)
    expect(release[1]).toBe('–')
    expect(release[2]).toBe('5m 0s')
    expect(release[3]).toBe('')
    const zeta = cellsOf(rows[3])
    expect(textOf(zeta[2])).toBe('–')
    expect(byClass(rows[2], 'bar').length).toBe(1)
    expect(byClass(rows[3], 'bar').length).toBe(1)
  })

  test('the measure select switches the bar widths: largest 300px, others proportional', () => {
    const state = new ViewState()
    const root = mountView(events, state)
    const widths = (row: FakeNode): number[] => byClass(row, 'bar').map((b) => Number(/width:\s*(\d+)px/.exec(b.attributes.style ?? '')?.[1]))
    const timeRows = rowsOf(root)
    expect(widths(timeRows[0])).toEqual([200, 300])
    expect(widths(timeRows[1])).toEqual([200, 200])
    expect(widths(timeRows[2])).toEqual([100])
    byControl(root, 'measure')!.value = 'output'
    byControl(root, 'measure')!.dispatch('change')
    const outRows = rowsOf(root)
    expect(widths(outRows[0])).toEqual([300, 200])
    expect(widths(outRows[1])).toEqual([0, 0])
    byControl(root, 'measure')!.value = 'loops'
    byControl(root, 'measure')!.dispatch('change')
    expect(state.compareMeasure).toBe('loops')
  })

  test('a non-zero value is never narrower than 2px', () => {
    const tiny = [
      ...block('r1', DAY_A, 'Backend', 0, [{ output: 1000 }]),
      ...block('r2', DAY_B, 'Backend', 0, [{ output: 1 }]),
    ]
    const root = mountView(tiny)
    byControl(root, 'measure')!.value = 'output'
    byControl(root, 'measure')!.dispatch('change')
    const widths = byClass(rowsOf(root)[0], 'bar').map((b) => Number(/width:\s*(\d+)px/.exec(b.attributes.style ?? '')?.[1]))
    expect(widths).toEqual([300, 2])
  })

  test('the same run in both selectors shows every change as no change', () => {
    const state = new ViewState()
    state.set({ compareA: 'r1', compareB: 'r1' })
    const root = mountView(events, state)
    const deltas = byClass(root, 'compare-delta').map(textOf)
    expect(deltas.slice(0, 5)).toEqual(['no change', 'no change', 'no change', 'no change', 'no change'])
    expect(rowsOf(root).map((r) => cellsOf(r)[3]).filter((c) => c !== undefined).every((c) => textOf(c) === 'no change' || textOf(c) === '')).toBe(true)
  })

  test('changing a run select re-renders through the state', () => {
    const state = new ViewState()
    const root = mountView([...events, ...block('r3', DAY_B, 'Backend', 0, [{ output: 50 }])], state)
    byControl(root, 'run-b')!.value = 'r3'
    byControl(root, 'run-b')!.dispatch('change')
    expect(state.compareB).toBe('r3')
    expect(byControl(root, 'run-b')!.value).toBe('r3')
  })
})

describe('empty states', () => {
  test('one run shows the exact notice and no selectors or table', () => {
    const root = mountView(RUN_A)
    expect(textOf(root)).toBe('Only one run in this log. Build the viewer with --compare <case> to add a second.')
    expect(byControl(root, 'run-a')).toBeUndefined()
    expect(all(root, (n) => n.nodeName === 'table').length).toBe(0)
  })

  test('no run id shows the no runs notice', () => {
    const root = mountView([ev({ run_id: '' })])
    expect(textOf(root)).toBe('No runs in this log.')
  })

  test('labels that collide get " (run 2)" in the selector', () => {
    const same = [...block('r1', DAY_A, 'Backend', 0, [{}]), ...block('r2', DAY_A, 'Backend', 60, [{}])]
    const root = mountView(same)
    const labels = all(root, (n) => n.nodeName === 'option').map(textOf)
    expect(labels).toContain('demo-app, 14 Dec')
    expect(labels).toContain('demo-app, 14 Dec (run 2)')
  })
})

describe('hostile values', () => {
  test('a run id and case name with markup render as text', () => {
    const hostile = '<img onerror=x>'
    const events = [
      ...block(hostile, DAY_A, 'Backend', 0, [{ output: 5 }]),
      ...block('r2', DAY_B, 'Backend', 0, [{ output: 5 }]),
    ].map((e) => (e.run_id === hostile ? { ...e, case: hostile } : e))
    const root = mountView(events)
    expect(all(root, (n) => n.nodeName === 'img').length).toBe(0)
    // one option in each of the two run selects
    expect(all(root, (n) => n.nodeName === 'option' && n.attributes.value === hostile).length).toBe(2)
    expect(textOf(root)).toContain(`${hostile}, 14 Dec`)
  })
})

describe('shell', () => {
  test('at #compare the Compare tab is an active link and no tab is a dead span', () => {
    g.location = { hash: '#compare' }
    const root = new FakeDocument(['app']).createElement('div')
    const shellData: ShellData = { ...data([...RUN_A, ...RUN_B]), caseName: 'demo-app', truncated: null }
    Shell.render(root as unknown as HTMLElement, shellData)
    all(root, (n) => n.attributes['data-control'] === 'mode' && n.attributes.value === 'stage')[0]!.dispatch('click')
    const tabs = all(root, (n) => cls(n).split(' ').includes('tab'))
    const compare = tabs.find((t) => textOf(t) === 'Compare')!
    expect(compare.nodeName).toBe('a')
    expect(cls(compare)).toBe('tab active')
    expect(compare.attributes.href).toBe('#compare')
    expect(tabs.filter((t) => t.nodeName === 'span').length).toBe(0)
    expect(byControl(root, 'run-a')).toBeDefined()
  })
})

describe('layout', () => {
  const rules = (css: string): { selector: string; body: string }[] =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }))

  test('compare rules use only the hairline border and no all-caps text', () => {
    const compare = rules(STYLE).filter((r) => r.selector.includes('compare'))
    expect(compare.length).toBeGreaterThan(0)
    for (const r of compare) {
      for (const [, value] of r.body.matchAll(/(?:^|[\s;])border(?:-(?:top|bottom|left|right))?:\s*([^;]+)/g)) {
        expect({ selector: r.selector, value: ['none', '0'].includes(value.trim()) || value.includes('var(--hairline)') }).toEqual({ selector: r.selector, value: true })
      }
      expect({ selector: r.selector, upper: /text-transform:\s*uppercase/.test(r.body) }).toEqual({ selector: r.selector, upper: false })
    }
  })

  test('the view root has the compare class', () => {
    const root = mountView(RUN_A)
    expect(root.children.length).toBeGreaterThan(0)
    expect(byClass(root, 'compare-view').length).toBe(1)
  })
})
