import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { makeReportFixture } from '../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { CompareSetupsPage } from './compare-setups-page'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

function ev(overrides: Partial<ProcessEvent> & { id: string; ts: number; session_id: string; task_id: string }): ProcessEvent {
  return {
    v: 1,
    run_id: 'r1',
    case: 'demo-shop',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Edit',
    command_head: '',
    command_sub: '',
    file_paths: ['src/app.ts'],
    actor: { kind: 'main', model: 'claude-sonnet-5-5' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 100, output: 50, cache_read: 0, cache_write: 0 },
    duration_ms: 1000,
    commit_sha: '',
    harness: 'claude-code',
    source: 'live',
    approximate: false,
    ...overrides,
  }
}

function makeTaskEvents(opts: {
  sessionId: string
  taskId: string
  baseTs: number
  model: string
  harness?: string
  prompt: string
  runId?: string
  withLoop?: boolean
  withRework?: boolean
  finish?: boolean
}): ProcessEvent[] {
  const { sessionId, taskId, baseTs, model, harness = 'claude-code', prompt, runId = 'r1', withLoop = false, withRework = false, finish = true } = opts
  const actor = { kind: 'main' as const, model }
  const list: ProcessEvent[] = [
    ev({ id: `${taskId}:stage0`, ts: baseTs, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Build', event_type: 'stage_move', raw_tool: '', actor }),
    ev({ id: `${taskId}:p`, ts: baseTs + 100, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Build', event_type: 'user_prompt', prompt_tag: 'new_request', raw_tool: '', intent: prompt, actor }),
    ev({ id: `${taskId}:e1`, ts: baseTs + 200, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Build', event_type: 'tool_call', raw_tool: 'Edit', file_paths: ['src/a.ts'], actor }),
  ]
  if (withLoop) {
    list.push(
      ev({ id: `${taskId}:t1`, ts: baseTs + 300, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Test', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', outcome: { status: 'fail' }, actor }),
      ev({ id: `${taskId}:e2`, ts: baseTs + 400, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Build', event_type: 'tool_call', raw_tool: 'Edit', file_paths: ['src/a.ts'], actor }),
      ev({ id: `${taskId}:t2`, ts: baseTs + 500, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Test', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', outcome: { status: 'fail' }, actor }),
      ev({ id: `${taskId}:e3`, ts: baseTs + 600, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Build', event_type: 'tool_call', raw_tool: 'Edit', file_paths: ['src/a.ts'], actor }),
    )
  }
  if (withRework) {
    list.push(
      ev({ id: `${taskId}:s1`, ts: baseTs + 700, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Test', event_type: 'stage_move', raw_tool: '', actor }),
      ev({ id: `${taskId}:s2`, ts: baseTs + 800, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Build', event_type: 'stage_move', raw_tool: '', actor }),
      ev({ id: `${taskId}:s3`, ts: baseTs + 900, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Test', event_type: 'stage_move', raw_tool: '', actor }),
    )
  }
  if (finish) {
    list.push(
      ev({ id: `${taskId}:c`, ts: baseTs + 1000, session_id: sessionId, task_id: taskId, run_id: runId, harness, stage: 'Test', event_type: 'commit', raw_tool: '', commit_sha: 'abc', actor }),
    )
  }
  return list
}

function makeRichEvents(): ProcessEvent[] {
  const events: ProcessEvent[] = []
  let ts = 1_700_000_000_000
  // 5 Sonnet tasks (bugfix), 2 with rework/loops
  for (let i = 1; i <= 5; i++) {
    events.push(...makeTaskEvents({
      sessionId: 's-sonnet',
      taskId: `son-${i}`,
      baseTs: ts,
      model: 'claude-sonnet-5-5',
      harness: 'claude-code',
      prompt: `fix rounding issue ${i}`,
      runId: 'r1',
      withRework: i <= 2,
      withLoop: i === 1,
      finish: i <= 4,
    }))
    ts += 10_000
  }
  // 5 Opus tasks (bugfix), 0 detours -> should be marked green fewest
  for (let i = 1; i <= 5; i++) {
    events.push(...makeTaskEvents({
      sessionId: 's-opus',
      taskId: `opus-${i}`,
      baseTs: ts,
      model: 'claude-opus-5-5',
      harness: 'claude-code',
      prompt: `fix tax calc ${i}`,
      runId: 'r2',
      withRework: false,
      withLoop: false,
      finish: true,
    }))
    ts += 10_000
  }
  // 2 Haiku tasks (under tooFew = 5) -> should show "too few"
  for (let i = 1; i <= 2; i++) {
    events.push(...makeTaskEvents({
      sessionId: 's-haiku',
      taskId: `haiku-${i}`,
      baseTs: ts,
      model: 'claude-haiku-5-5',
      harness: 'opencode',
      prompt: `fix button label ${i}`,
      runId: 'r3',
      withRework: false,
      finish: true,
    }))
    ts += 10_000
  }
  return events
}

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

function registry() {
  return DefaultPages.create().register('compare', 'setups', CompareSetupsPage.render)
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
  g.location = { hash: '#compare/setups' }
  g.window = { onkeydown: null, onhashchange: null }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('CompareSetupsPage', () => {
  test('renders board 19 copy, controls, headers, and summary line at #compare/setups', () => {
    const events = makeRichEvents()
    const root = renderAt('#compare/setups', {
      events,
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 5 } },
      sessionBranches: { 's-sonnet': 'feature/a', 's-opus': 'feature/b', 's-haiku': 'fix/c' },
    })
    const text = root.textContent
    expect(text).toContain('By problem type')
    expect(text).toContain('By stage')
    expect(text).toContain('Compare')
    expect(text).toContain('Sides')
    expect(text).toContain('Only')
    expect(text).toContain('Detours per task:')
    expect(text).toContain('All tasks count, finished or not. Green marks the fewest detours in a type, only when every side has 20 tasks or more there. A model with fewer than 5 tasks in a type shows “too few”.')
    const headers = all(root, (n) => n.nodeName === 'th').map((h) => h.textContent)
    // "finished" is the score's word (a verified end or 3 tool calls or more); this column counts verified ends only, so it has its own name
    expect(headers).toEqual(['Type', 'Model', 'Tasks', 'Finished', 'Finish rate', 'Repeats / task', 'Redone work / task', 'Detours / task', 'Steps to finish'])
    expect(text).toContain('Finished: the task ended in a commit, or a test passed after its last failure, and you did not correct it.')
    expect(text).toContain('Detours: repeats plus returns per task, where a task that has both counts one less, as one stretch of work.')
    // the figure counts each step that kept failing once per task, not its failed runs
    expect(text).toContain('Repeats: steps that kept failing in a task, each counted once however often it ran, per task.')
    expect(text).not.toContain('Finished here means')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('shows "too few" under config.thresholds.tooFew and highlights fewest detours in green', () => {
    const events = makeRichEvents()
    const root = renderAt('#compare/setups', {
      events,
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 5 } },
      sessionBranches: { 's-sonnet': 'feature/a', 's-opus': 'feature/b', 's-haiku': 'fix/c' },
    })
    expect(root.textContent).toContain('too few')
    // a green verdict needs 20 tasks or more on each side compared; with 5 the difference may be chance
    expect(cls(root, 'tm-good').length).toBe(0)
    expect(root.textContent).toContain('Too few tasks yet to say which is better.')
    expect(root.textContent).toContain('Each side needs 20 tasks, and the sides did different kinds of task.')
  })

  test('expanding a row reveals sample tasks with links to #work/tasks?task=<id> and Show all N tasks', () => {
    const events = makeRichEvents()
    const root = renderAt('#compare/setups', {
      events,
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 5 } },
      sessionBranches: { 's-sonnet': 'feature/a', 's-opus': 'feature/b', 's-haiku': 'fix/c' },
    })
    const sonnetBtn = all(root, (n) => n.attributes['data-control'] === 'open' && n.textContent.includes('Sonnet 5.5'))[0]
    expect(sonnetBtn).toBeDefined()
    sonnetBtn.dispatch('click')
    const taskLinks = all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/tasks?task='))
    expect(taskLinks.length).toBe(3)
    const moreBtn = all(root, (n) => n.attributes['data-control'] === 'all')[0]
    expect(moreBtn?.textContent).toBe('Show all 5 tasks')
    moreBtn.dispatch('click')
    expect(all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/tasks?task=')).length).toBe(5)
  })

  test('switching Compare dimension recomputes table header and rows, and By stage navigates to #compare/runs', () => {
    const events = makeRichEvents()
    const root = renderAt('#compare/setups', {
      events,
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 5 } },
      sessionBranches: { 's-sonnet': 'feature/a', 's-opus': 'feature/b', 's-haiku': 'fix/c' },
    })
    const bySelect = all(root, (n) => n.attributes['data-control'] === 'by')[0]
    bySelect.value = 'harness'
    bySelect.dispatch('change')
    const headers = all(root, (n) => n.nodeName === 'th').map((h) => h.textContent)
    expect(headers[1]).toBe('Harness')
    // the harness side reads by its display name (HarnessName), not the recorded id
    expect(root.textContent).toContain('Claude Code')
    expect(root.textContent).not.toContain('claude-code')
    expect(root.textContent).toContain('OpenCode')

    const byStageBtn = all(root, (n) => n.attributes['data-control'] === 'mode' && n.textContent === 'By stage')[0]
    byStageBtn.dispatch('click')
    expect((g.location as { hash: string }).hash).toBe('#compare/runs')
  })

  test('shows clean empty state when zero events match filters', () => {
    const events = makeRichEvents()
    const data = makeReportFixture({ events })
    const host = (g.document as FakeDocument).createElement('div')
    CompareSetupsPage.render(host as unknown as HTMLElement, {
      data,
      events: [],
      route: { tab: 'compare', section: 'setups' },
      state: { sessions: [], filter: {}, period: '30d', taskType: null, scoringMode: 'auto', openMenu: null, searchQuery: '', sessionsTab: 'sessions', flowMode: 'loops', on() {}, clearListeners() {}, set() {} } as never,
      navigate() {},
      rerender() {},
    })
    expect(host.textContent).toContain('No events match these filters.')
  })

  test('renders hostile HTML in model, branch, and task prompt as literal text only', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const events = makeTaskEvents({
      sessionId: 's-x',
      taskId: 't-x',
      baseTs: 1_700_000_000_000,
      model: hostile,
      prompt: hostile,
    })
    const root = renderAt('#compare/setups', {
      events,
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 1 } },
      sessionBranches: { 's-x': hostile },
    })
    const openBtn = all(root, (n) => n.attributes['data-control'] === 'open')[0]
    openBtn.dispatch('click')
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('tasks no type rule matched show as Other work with their count, never as "general" (v1-01 item 4)', () => {
    // one task whose prompt no type rule matches, and too long to be a follow-up of the request before it
    const vague = makeTaskEvents({ sessionId: 's-sonnet', taskId: 'son-vague', baseTs: 1_800_000_000_000, model: 'claude-sonnet-5-5', harness: 'claude-code', prompt: 'hmm, so now we are here and I would like this to be as nice as it was on that day, with the same feel and the same kind of calm to it, you know the one', runId: 'r1', withRework: false, withLoop: false, finish: true })
    const root = renderAt('#compare/setups', {
      events: [...makeRichEvents(), ...vague],
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 5 } },
      sessionBranches: { 's-sonnet': 'feature/a', 's-opus': 'feature/b', 's-haiku': 'fix/c' },
    })
    const typeCells = all(root, (n) => n.nodeName === 'td').map((c) => c.textContent)
    expect(typeCells).not.toContain('general')
    expect(typeCells).toContain('Other work')
  })

  test('task types and models read in plain words, never raw ids', () => {
    const root = renderAt('#compare/setups')
    const text = root.textContent
    expect(text).not.toMatch(/\bbugfix\b|\bops\b|Untyped|claude-(opus|sonnet|haiku)-\d/)
  })
})

test('a harness shows by the name a person reads, not its recorded id', () => {
  const ctx = { events: [] } as unknown as Parameters<typeof CompareSetupsPage.label>[2]
  expect(CompareSetupsPage.label('harness', 'claude-code', ctx)).toBe('Claude Code')
  expect(CompareSetupsPage.label('harness', 'codex', ctx)).toBe('Codex')
})

test('with too few tasks the headline is one short sentence; the per-side figures sit under it', () => {
  const root = renderAt('#compare/setups')
  const h = all(root as unknown as FakeNode, (n) => n.nodeName.toLowerCase() === 'h2' && String(n.attributes.class ?? '').includes('tm-page-h'))[0]!
  expect(h.textContent).toBe('Too few tasks yet to say which is better.')
  expect(root.textContent).toContain('Detours per task:')
})

describe('CompareSetupsPage: bars under 20 tasks', () => {
  test('a side under 20 tasks gets a hollow grey bar, labelled a rough guide, never a solid coloured one', () => {
    const root = renderAt('#compare/setups', {
      events: makeRichEvents(),
      config: { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew: 5 } },
      sessionBranches: { 's-sonnet': 'feature/a', 's-opus': 'feature/b', 's-haiku': 'fix/c' },
    })
    const bars = all(root, (n) => (n.attributes.style ?? '').includes('height:8px'))
    expect(bars.length).toBeGreaterThan(0) // the values still have bars
    for (const b of bars) {
      expect(b.attributes['data-tentative']).toBe('true')
      expect(b.attributes.style).toContain('background:transparent')
      expect(b.attributes.style).toContain('border:1px solid var(--muted)')
      expect(b.attributes.title).toBe('Fewer than 20 tasks: a rough guide, not a result')
    }
    expect(root.textContent).toContain('Hollow bars: fewer than 20 tasks, a rough guide only.')
  })
})

test('the setups answer line and rows use the compare sizes (T4)', () => {
  const root = renderAt('#compare/setups') as unknown as FakeNode
  expect(cls(root, 'tm-setups-table').length).toBe(1)
  expect(cls(root, 'tm-h1')[0]!.textContent).toBe('Too few tasks yet to say which is better.')
})
