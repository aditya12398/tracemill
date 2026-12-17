import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { CompareTab } from './compare-tab'
import type { ViewerData } from './graph-view'
import { ProblemTypeView } from './problem-type-view'
import { Shell, type ShellData } from './shell'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import type { TaskProfile } from '../../../hooks/process/analysis/task-profiler'

const SONNET = 'claude-sonnet-5-5'
const OPUS = 'claude-opus-5-5'

const prof = (over: Partial<TaskProfile> & { key: string }): TaskProfile => ({
  session_id: 's', task_id: 'T-1', run_id: 'r1', case: 'app', started: 0,
  harness: 'claude', model: SONNET, problem_class: 'feature', reason: 'prompt said "add"',
  request: 'Add shares', finished: true, steps: 10, loops: 0, rework: 0, detours: 0, stagesRecorded: true,
  ...over,
})

/** Sonnet: 4 tasks; Opus: 3 tasks; Sonnet bugfix has 2 tasks, Opus bugfix has 1 (too few at 2) */
const base: TaskProfile[] = [
  prof({ key: 'S1', session_id: 's1', steps: 10, loops: 1, detours: 1 }),
  prof({ key: 'S2', session_id: 's2', steps: 20, rework: 1, detours: 1 }),
  prof({ key: 'S3', session_id: 's3', problem_class: 'bugfix', finished: false, steps: null }),
  prof({ key: 'S4', session_id: 's4', problem_class: 'bugfix', steps: 30 }),
  prof({ key: 'O1', session_id: 'o1', model: OPUS, steps: 8 }),
  prof({ key: 'O2', session_id: 'o2', model: OPUS, steps: 12 }),
  prof({ key: 'O3', session_id: 'o3', model: OPUS, problem_class: 'bugfix', steps: 6 }),
]

const config = (tooFew: number): ProcessConfig => ({ ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, tooFew } })
const data = (profiles: TaskProfile[], over: Partial<ViewerData> = {}): ViewerData => ({ events: [], config: config(2), profiles, caseName: 'app', ...over })

function ev(session: string, run = 'r1', over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1, id: `${session}:${run}`, ts: Date.UTC(2026, 11, 14, 9), run_id: run, session_id: session, task_id: 'T-1', case: 'app', stage: 'Build',
    event_type: 'tool_call', raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '',
    outcome: { status: 'ok' }, tokens: { input: 0, output: 10, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
    ...over,
  }
}

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument([])
  g.window = undefined
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

const all = (n: FakeNode, pred: (x: FakeNode) => boolean = () => true): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const cls = (n: FakeNode, name: string): FakeNode[] => all(n, (x) => (x.attributes.class ?? '').split(' ').includes(name))
const ctl = (n: FakeNode, name: string): FakeNode[] => all(n, (x) => x.attributes['data-control'] === name)
const options = (n: FakeNode): string[] => all(n, (x) => x.nodeName === 'option').map((o) => o.textContent)
const bodyRows = (root: FakeNode): FakeNode[] => all(root, (x) => x.nodeName === 'tr' && x.parentNode?.nodeName === 'tbody')
const cells = (tr: FakeNode): FakeNode[] => tr.children.filter((c) => c.nodeName === 'td')
/** counted from the right: steps is last, then detours, then rework; the type cell is only on a type's first row */
const fromEnd = (tr: FakeNode, n: number): FakeNode => cells(tr)[cells(tr).length - n]!
const texts = (tr: FakeNode): string[] => cells(tr).map((c) => c.textContent)
const isGood = (x: FakeNode): boolean => (x.attributes.class ?? '').split(' ').includes('good')

const render = (profiles: TaskProfile[], state = new ViewState(), over: Partial<ViewerData> = {}): FakeNode => {
  const root = new FakeDocument([]).createElement('div')
  new ProblemTypeView(state, data(profiles, over)).render(root as unknown as HTMLElement)
  return root
}

describe('Compare by problem type', () => {
  test('the Compare tab opens on By problem type, with the headline and the table', () => {
    g.location = { hash: '#compare' }
    const root = new FakeDocument(['app']).createElement('div')
    const shell: ShellData = { caseName: 'app', events: [ev('s1')], config: config(2), truncated: null, profiles: base }
    Shell.render(root as unknown as HTMLElement, shell)
    expect(ctl(root, 'mode').map((b) => b.textContent)).toEqual(['By problem type', 'By stage'])
    expect(cls(root, 'headline')[0].textContent.startsWith('Detours per task:')).toBe(true)
    expect(cls(root, 'compare-types').length).toBe(1)
  })

  test('one row per type and side, with exact figures', () => {
    const root = render(base)
    expect(all(root, (x) => x.nodeName === 'th').map((x) => x.textContent)).toEqual(['Type', 'Model', 'Tasks', 'Finished', 'Finish rate', 'Loops / task', 'Rework / task', 'Detours / task', 'Steps to finish'])
    expect(bodyRows(root).map(texts)).toEqual([
      ['All types', 'Opus 5.5 ▸', '3', '3', '100%', '0.00', '0.00', '0.00', '8'],
      ['', 'Sonnet 5.5 ▸', '4', '3', '75%', '0.25', '0.25', '0.50', '20'],
      ['bugfix', 'Opus 5.5 ▸', '1', '1', 'too few'],
      ['', 'Sonnet 5.5 ▸', '2', '1', '50%', '0.00', '0.00', '0.00', '30'],
      ['feature', 'Opus 5.5 ▸', '2', '2', '100%', '0.00', '0.00', '0.00', '10'],
      ['', 'Sonnet 5.5 ▸', '2', '2', '100%', '0.50', '0.50', '1.00', '15'],
    ])
  })

  test('the headline reads the All rows, and a side too few says so', () => {
    expect(cls(render(base), 'headline')[0].textContent).toBe('Detours per task: Opus 5.5 0.00 over 3 tasks, Sonnet 5.5 0.50 over 4 tasks.')
    const small = [prof({ key: 'H1', session_id: 'h1', model: 'claude-haiku-5-5' }), ...base.slice(0, 2)]
    expect(cls(render(small), 'headline')[0].textContent).toBe('Detours per task: Haiku 5.5 too few (1 task), Sonnet 5.5 1.00 over 2 tasks.')
  })

  test('green marks the fewest detours in a type, ties included', () => {
    const tie = [prof({ key: 'A1', session_id: 'a1' }), prof({ key: 'A2', session_id: 'a2' }), prof({ key: 'B1', session_id: 'b1', model: OPUS }), prof({ key: 'B2', session_id: 'b2', model: OPUS })]
    const root = render(tie)
    expect(bodyRows(root).length).toBe(4)
    expect(all(root, isGood).length).toBe(4)
  })

  test('a type with one eligible side marks nothing green', () => {
    const rows = bodyRows(render(base))
    expect(all(fromEnd(rows[3], 2), isGood).length).toBe(0)
    expect(all(fromEnd(rows[4], 2), isGood).length).toBe(1)
  })

  test('green is off, and the legend says why, when a side has no recorded stages', () => {
    const loopsOnly = base.map((p) => (p.model === OPUS ? { ...p, stagesRecorded: false } : p))
    const root = render(loopsOnly)
    expect(cls(root, 'compare-legend')[0].textContent).toBe('All tasks count, finished or not. A side with no recorded stages shows no rework, and its detours count loops only, so nothing is marked green. A side with fewer than 2 tasks in a type shows “too few”.')
    expect(all(root, isGood).length).toBe(0)
    const opus = bodyRows(root)[0]
    expect(fromEnd(opus, 3).textContent).toBe('—')
    expect(fromEnd(opus, 2).textContent).toContain('loops only')
  })

  test('steps to finish says how many finished tasks it is the median of', () => {
    const rows = bodyRows(render(base))
    expect(fromEnd(rows[5], 1).attributes.title).toBe('median of 2 finished tasks')
    expect(fromEnd(rows[3], 1).attributes.title).toBe('median of 1 finished task')
  })

  test('the bars are as wide as the largest detours per task, at most 160px', () => {
    const rows = bodyRows(render(base))
    expect(all(fromEnd(rows[5], 2), (x) => (x.attributes.style ?? '').includes('width: 160px')).length).toBe(1)
    expect(all(fromEnd(rows[1], 2), (x) => (x.attributes.style ?? '').includes('width: 80px')).length).toBe(1)
    expect(all(fromEnd(rows[0], 2), (x) => (x.attributes.class ?? '') === 'bar').length).toBe(0)
  })

  test('changing the dimension re-draws the table by that dimension', () => {
    const branches = { s1: 'feature/a', s2: 'feature/a', s3: 'feature/b', s4: 'feature/b' }
    const state = new ViewState()
    const root = render(base, state, { sessionBranches: branches })
    expect(ctl(root, 'by')[0].children.length).toBe(4)
    expect(options(ctl(root, 'by')[0])).toEqual(['Harness', 'Model', 'Branch', 'Run'])
    const by = ctl(root, 'by')[0]
    by.value = 'branch'
    by.dispatch('change')
    expect(state.compareBy).toBe('branch')
    const shown = bodyRows(root).map((tr) => texts(tr)[1])
    expect(shown).toContain('feature/a ▸')
    expect(all(root, (x) => x.nodeName === 'th')[1].textContent).toBe('Branch')
  })

  test('unticking a side hides it, and the last side cannot be unticked', () => {
    const state = new ViewState()
    const root = render(base, state)
    const opus = ctl(root, 'side').find((b) => b.attributes.value === OPUS) as FakeNode & { checked: boolean }
    opus.checked = false
    opus.dispatch('change')
    expect(state.compareSides).toEqual([SONNET])
    expect(bodyRows(root).length).toBe(3)
    const sonnet = ctl(root, 'side').find((b) => b.attributes.value === SONNET) as FakeNode & { checked: boolean }
    sonnet.checked = false
    sonnet.dispatch('change')
    expect(state.compareSides).toEqual([SONNET])
    expect(bodyRows(root).length).toBe(3)
  })

  test('Only narrows the tasks before anything is compared', () => {
    const branches = { s1: 'feature/a', s2: 'feature/a', s3: 'feature/b', s4: 'feature/b' }
    const state = new ViewState()
    const root = render(base, state, { sessionBranches: branches })
    const only = ctl(root, 'only')[0]
    expect(options(only)).toEqual(['Everything', 'Harness: claude', 'Branch: feature/a', 'Branch: feature/b', 'Run: r1'])
    only.value = 'branch=feature/a'
    only.dispatch('change')
    expect(state.compareOnly).toBe('branch=feature/a')
    const rows = bodyRows(root)
    expect(rows.map(texts)).toEqual([
      ['All types', 'Sonnet 5.5 ▸', '2', '2', '100%', '0.50', '0.50', '1.00', '15'],
      ['feature', 'Sonnet 5.5 ▸', '2', '2', '100%', '0.50', '0.50', '1.00', '15'],
    ])
  })

  test('an open row lists its tasks with reasons and results, and Show all lists the rest', () => {
    const many = [
      prof({ key: 'k1', session_id: 'k1', request: 'Add shares', loops: 1, rework: 1, detours: 1, steps: 10 }),
      prof({ key: 'k2', session_id: 'k2', request: '', finished: false, steps: null }),
      prof({ key: 'k3', session_id: 'k3', request: '<b>bold</b>' }),
      prof({ key: 'k4', session_id: 'k4', request: 'four' }),
      prof({ key: 'k5', session_id: 'k5', request: 'five' }),
    ]
    const state = new ViewState()
    const root = render(many, state)
    const open = ctl(root, 'open')[0]
    open.dispatch('click')
    expect(state.compareOpen).toBe(`${SONNET}\nall`)
    const panel = cls(root, 'compare-open')[0]
    const tasks = cls(panel, 'compare-task')
    expect(tasks.length).toBe(3)
    expect(tasks[0].textContent).toContain('Add shares')
    expect(tasks[0].textContent).toContain('prompt said "add"')
    expect(tasks[0].textContent).toContain('finished · 1 loop · 1 rework · 10 steps')
    expect(tasks[1].textContent).toContain('(no request)')
    expect(tasks[1].textContent).toContain('not finished')
    expect(tasks[2].textContent).toContain('<b>bold</b>')
    const showAll = ctl(panel, 'all')[0]
    expect(showAll.textContent).toBe('Show all 5 tasks')
    showAll.dispatch('click')
    expect(cls(root, 'compare-task').length).toBe(5)
    expect(ctl(root, 'all').length).toBe(0)
  })

  test('a stored side or filter that no longer exists is dropped silently', () => {
    const state = new ViewState()
    state.set({ compareSides: ['claude-gone'], compareOnly: 'branch=gone', compareOpen: 'claude-gone\nfeature' })
    const root = render(base, state)
    expect(bodyRows(root).length).toBe(6)
    expect(ctl(root, 'only')[0].value).toBe('')
  })

  test('By stage shows the run comparison screen, and By problem type comes back', () => {
    const runs = [ev('s1', 'r1'), ev('s2', 'r2', { ts: Date.UTC(2026, 11, 15, 9) })]
    const state = new ViewState()
    const root = new FakeDocument([]).createElement('div')
    const tab = new CompareTab(state, { events: runs, config: config(2), profiles: base })
    tab.render(root as unknown as HTMLElement)
    expect(cls(root, 'compare-types').length).toBe(1)
    ctl(root, 'mode').find((b) => b.attributes.value === 'stage')!.dispatch('click')
    expect(state.compareMode).toBe('stage')
    expect(ctl(root, 'run-a').length).toBe(1)
    expect(cls(root, 'compare-types').length).toBe(0)
    ctl(root, 'mode').find((b) => b.attributes.value === 'type')!.dispatch('click')
    expect(cls(root, 'compare-types').length).toBe(1)
  })
})

describe('Compare table layout', () => {
  test('every row fills all nine columns, so figures stay under their headings', () => {
    const state = new ViewState()
    state.compareOpen = `${OPUS}\nall`
    for (const tr of bodyRows(render(base, state))) {
      expect(cells(tr).reduce((n, td) => n + Number(td.attributes.colspan ?? 1), 0)).toBe(9)
    }
  })
})
