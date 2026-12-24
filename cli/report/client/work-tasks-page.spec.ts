import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { JudgeFixture } from '../fixtures/judge-fixture'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { FinishedTasks } from './finished-tasks'
import { ReportShell } from './report-shell'
import { WorkEventDetailPage } from './work-event-detail-page'
import { WorkTasksPage } from './work-tasks-page'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

const nodes = (root: FakeNode, tag: string, control: string): FakeNode[] =>
  all(root, (n) => n.nodeName === tag && n.attributes['data-control'] === control)
/** a closed session draws its rows when it is opened */
function openAll(root: FakeNode): FakeNode {
  for (const box of cls(root, 'tm-t3-group')) {
    ;(box as unknown as { open: boolean }).open = true
    box.dispatch('toggle')
  }
  return root
}
const rowsOf = (root: FakeNode): FakeNode[] => cls(openAll(root), 'tm-task-row')
const keyOf = (e: { session_id: string; task_id: string }): string => `${e.session_id}/${e.task_id}`
const firstTask = (data: ReportData): string => keyOf([...data.events].sort((a, b) => a.ts - b.ts)[0]!)
const pickedRow = (root: FakeNode): FakeNode => cls(root, 'tm-task-row').find((r) => r.attributes['aria-current'] === 'true')!
const titleOf = (root: FakeNode): string => cls(root, 'tm-tasks-title')[0]!.textContent

/** `sessions` sessions of `each` tasks, a prompt and one call per task */
function manyTasks(sessions: number, each: number): ReportData {
  const base = makeReportFixture()
  const prompt = base.events.find((e) => e.event_type === 'user_prompt')!
  const call = base.events.find((e) => e.event_type === 'tool_call')!
  const events = []
  for (let s = 0; s < sessions; s++) {
    for (let t = 0; t < each; t++) {
      const ids = { session_id: `s${s}`, task_id: `t${t}` }
      const ts = prompt.ts + (s * each + t) * 60_000
      events.push({ ...prompt, ...ids, id: `s${s}:p${t}`, ts, intent: `task ${s}-${t}` })
      events.push({ ...call, ...ids, id: `s${s}:c${t}`, ts: ts + 1000 })
    }
  }
  return makeReportFixture({ events, sessionNames: {} })
}

function makeRegistry(): DefaultPages {
  return DefaultPages.create()
    .register('work', 'tasks', (host, ctx) => WorkTasksPage.render(host, ctx))
    .register('work', 'event', (host, ctx) => WorkEventDetailPage.render(host, ctx, ctx.route.id ?? ''))
}

function renderAt(hash: string, data: ReportData = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, makeRegistry())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  store = new Map()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  g.location = { hash: '#work/tasks' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('WorkTasksPage', () => {
  test('asks what happened in each task and answers with the finished fact', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks', data)
    const tasks = new Set(data.events.map(keyOf)).size
    const sessions = new Set(data.events.map((e) => e.session_id)).size
    expect(cls(root, 'tm-answer-q')[0]!.textContent).toBe('What happened in each task?')
    expect(cls(root, 'tm-answer-h')[0]!.textContent)
      .toBe(`${FinishedTasks.count(data.events, data.config)} of ${tasks} tasks finished, in ${sessions} ${sessions === 1 ? 'session' : 'sessions'}.`)
  })

  test('tabs with exact counts, search input and task rows at #work/tasks', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks', data)

    const pills = cls(root, 'tm-work-pill')
    expect(pills.length).toBe(8)
    const pillTexts = pills.map((p) => p.textContent)
    expect(pillTexts[0]).toBe(`All ${data.events.length}`)
    expect(pillTexts[1]).toBe(`Prompts ${data.events.filter((e) => e.event_type === 'user_prompt').length}`)
    expect(pillTexts[2]).toBe(`Corrections ${data.events.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction').length}`)
    expect(pillTexts[3]).toBe(`Failures ${data.events.filter((e) => e.outcome.status === 'fail').length}`)
    expect(pillTexts[4]).toBe(`Commits ${data.events.filter((e) => e.event_type === 'commit').length}`)
    expect(pillTexts[5]).toBe(`Decisions ${data.events.filter((e) => e.event_type === 'decision').length}`)
    expect(pillTexts[6]).toBe(`Agents ${data.events.filter((e) => e.event_type === 'agent_spawn').length}`)
    expect(pillTexts[7]).toBe(`Context loss ${data.events.filter((e) => e.event_type === 'context_loss').length}`)

    const search = nodes(root, 'input', 'task-search')[0]!
    expect(search.attributes.placeholder).toBe('Search prompts, files, commands')

    expect(rowsOf(root).length).toBe(new Set(data.events.map(keyOf)).size)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('the reading note is in the side panel, not on the page; the time label stays on the page', () => {
    const note = 'Each task is one line, with its task time: from your prompt to the next one, pauses included. Open it for its events; open an event for every recorded field.'
    const root = renderAt('#work/tasks')
    expect(root.textContent).not.toContain(note)
    expect(root.textContent).toContain('How to read this ›')
    expect(cls(root, 'tm-num-label').map((n) => n.textContent)).toContain('from your prompt to the next one')
    expect(renderAt('#work/tasks?more=how').textContent).toContain(note)
  })

  test('sessions are groups, newest first, with a date and a number of tasks; only the picked one is open', () => {
    const data = manyTasks(3, 2)
    const root = renderAt('#work/tasks', data)
    const heads = cls(root, 'tm-t3-head')
    expect(heads.map((h) => cls(h, 'tm-t3-tag')[0]!.textContent)).toEqual(['Session 3', 'Session 2', 'Session 1'])
    for (const h of heads) {
      expect(cls(h, 'tm-tasks-date')[0]!.textContent).toMatch(/^\d{1,2} [A-Z][a-z]{2}$/)
      expect(cls(h, 'tm-t3-count')[0]!.textContent).toBe('2 tasks')
    }
    expect(cls(root, 'tm-t3-group').map((g) => g.attributes.open !== undefined)).toEqual([true, false, false])
    expect(cls(root, 'tm-task-row').length).toBe(2)

    const search = nodes(root, 'input', 'task-search')[0]!
    search.value = 'task 1-0'
    search.dispatch('input')
    expect(cls(root, 'tm-t3-group').length).toBe(1)
    expect(cls(root, 'tm-t3-count')[0]!.textContent).toBe('1 of 2 tasks')
  })

  test('a named session is shown by its name', () => {
    const data = makeReportFixture()
    data.sessionNames = Object.fromEntries(data.events.map((e) => [e.session_id, 'Notifications']))
    const root = renderAt('#work/tasks', data)
    expect(cls(root, 'tm-t3-tag')[0]!.textContent).toBe('Notifications')
  })

  test('the first pick is the newest task with a failure, else the newest task', () => {
    const data = manyTasks(3, 2)
    for (const e of data.events) e.outcome = { ...e.outcome, status: 'ok' }
    expect(titleOf(renderAt('#work/tasks', data))).toBe('task 2-1')
    const failing = manyTasks(3, 2)
    for (const e of failing.events) e.outcome = { ...e.outcome, status: e.id === 's1:c0' ? 'fail' : 'ok' }
    const root = renderAt('#work/tasks', failing)
    expect(titleOf(root)).toBe('task 1-0')
    expect(pickedRow(root).textContent).toContain('1 failed')
    const values = cls(root, 'tm-num').map((n) => n.textContent)
    expect(values).toEqual(['1s', '2', '1'])
  })

  test('5,000 tasks draw in capped lots, and the right side holds only the picked task', () => {
    const root = renderAt('#work/tasks', manyTasks(100, 50))
    expect(cls(root, 'tm-t3-group').length).toBe(50)
    expect(cls(root, 'tm-task-row').length).toBeLessThanOrEqual(50)
    expect(cls(root, 'tm-task-event').length).toBe(2)
    expect(root.textContent).toContain('Show the other 50')
  })

  test('under an event filter the matching events are marked, with a way to show all', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks?filter=commit', data)
    const key = pickedRow(root).attributes['data-task']!
    const events = data.events.filter((e) => keyOf(e) === key)
    const marked = cls(root, 'highlighted')
    expect(marked.length).toBe(events.filter((e) => e.event_type === 'commit').length)
    if (events.length > 6) {
      expect(cls(root, 'tm-task-event').length).toBe(marked.length)
      cls(root, 'tm-task-more')[0]!.dispatch('click')
    }
    expect(cls(root, 'tm-task-event').length).toBe(events.length)
  })

  test('one failed call is one failure, though the log holds two records of it', () => {
    const data = makeReportFixture()
    const before = data.events.filter((e) => e.outcome.status === 'fail').length
    const call = data.events.find((e) => e.event_type === 'tool_call' && e.outcome.status === 'fail')!
    data.events.push({ ...call, id: `${call.id}:err`, event_type: 'friction', friction_kind: 'tool_error' })
    const root = renderAt('#work/tasks', data)
    expect(cls(root, 'tm-work-pill')[3].textContent).toBe(`Failures ${before}`)
  })

  test('pre-filters by ?filter=correction query param and shows Correction dot tags', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks?filter=correction', data)
    const corrPill = cls(root, 'tm-work-pill').find((p) => p.attributes['data-filter'] === 'correction')!
    expect(corrPill.attributes['aria-pressed']).toBe('true')
    const rows = rowsOf(root)
    expect(rows.length).toBe(3)
    for (const row of rows) {
      expect(row.textContent).toContain('Correction')
    }
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('search input filters tasks and shows empty state with Clear filter button when nothing matches', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks', data)
    const search = nodes(root, 'input', 'task-search')[0]!

    search.value = 'one cent'
    search.dispatch('input')
    expect(rowsOf(root).length).toBe(1)
    expect(root.textContent).toContain('fix totals off by one cent for three items')

    search.value = 'zzzz-no-such-task-9999'
    search.dispatch('input')
    expect(cls(root, 'tm-task-row').length).toBe(0)
    expect(cls(root, 'tm-task-event').length).toBe(0)
    expect(root.textContent).toContain('No tasks match this filter.')

    const clearBtn = nodes(root, 'button', 'clear-filter')[0]!
    clearBtn.dispatch('click')
    expect(rowsOf(root).length).toBeGreaterThan(1)
  })

  test('picking a task shows its event rows, each linking to #work/event/<id>', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks', data)
    const other = rowsOf(root).find((r) => r.attributes['aria-current'] === 'false')!
    other.dispatch('click')
    expect(other.attributes['aria-current']).toBe('true')
    expect(cls(root, 'tm-task-row').filter((r) => r.attributes['aria-current'] === 'true').length).toBe(1)
    expect(other.textContent).toContain(titleOf(root))
    const links = cls(root, 'tm-task-event')
    expect(links.length).toBe(data.events.filter((e) => keyOf(e) === other.attributes['data-task']).length)
    expect(links[0]!.attributes.href).toMatch(/^#work\/event\/.+/)
  })

  test('supports ?agent=<id>, ?task=<id>, ?step=<name>, and ?event=<id> redirect query params', () => {
    const data = makeReportFixture()
    const agentEv = data.events.find((e) => e.actor.agent_id)!
    const agentRoot = renderAt(`#work/tasks?agent=${encodeURIComponent(agentEv.actor.agent_id!)}`, data)
    expect(rowsOf(agentRoot).length).toBe(1)

    const taskKey = keyOf(data.events[0]!)
    const taskRoot = renderAt(`#work/tasks?task=${encodeURIComponent(taskKey)}`, data)
    expect(rowsOf(taskRoot).length).toBe(1)
    expect(pickedRow(taskRoot).attributes['data-task']).toBe(taskKey)
    expect(taskRoot.textContent).toContain(`Task: ${taskKey}`)
    nodes(taskRoot, 'button', 'clear-context')[0]!.dispatch('click')
    expect(rowsOf(taskRoot).length).toBeGreaterThan(1)
    expect(pickedRow(taskRoot).attributes['data-task']).toBe(taskKey)

    const stepRoot = renderAt('#work/tasks?step=Run%20tests', data)
    expect(rowsOf(stepRoot).length).toBeGreaterThan(0)

    const target = data.events[2]!
    const redirectRoot = renderAt(`#work/tasks?event=${encodeURIComponent(target.id)}`, data)
    expect((g.location as { hash: string }).hash).toBe(`#work/event/${encodeURIComponent(target.id)}`)
    expect(redirectRoot.textContent).toContain('When and where')
  })

  test('renders hostile prompts, commands, and file paths strictly as literal text', () => {
    const hostile = '<script>alert(1)</script>"><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const events = base.events.map((e, i) => i === 0
      ? { ...e, intent: hostile, command_head: hostile, file_paths: [hostile] }
      : i === 1
        ? { ...e, command_head: hostile, file_paths: [hostile] }
        : e)
    const root = renderAt(`#work/tasks?task=${encodeURIComponent(keyOf(events[0]!))}`, makeReportFixture({ events }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('event rows read in plain words: a model turn is the agent\'s reply, a stage move says so', () => {
    const data = makeReportFixture()
    const root = renderAt(`#work/tasks?task=${encodeURIComponent(firstTask(data))}`, data)
    const labels = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-ev-activity')).map((n) => n.textContent)
    expect(labels).not.toContain('Think')
    expect(labels).not.toContain('Stage move')
    // no event names: a question to you reads as one, a stage change is bookkeeping, not work
    expect(labels).not.toContain('Ask user')
    expect(labels).not.toContain('Moving to another stage')
    expect(labels).toContain('Asked you')
    expect(labels).toContain('New stage')
  })

  test('a question that waited for you says when you answered', () => {
    const data = makeReportFixture()
    const root = renderAt(`#work/tasks?task=${encodeURIComponent(firstTask(data))}`, data)
    expect(root.textContent).toMatch(/you answered after \d+m/)
  })

  test('each task names its session and its day, as Findings does', () => {
    const data = makeReportFixture()
    data.sessionNames = {}
    const root = renderAt('#work/tasks', data)
    expect(cls(root, 'tm-tasks-sub')[0]!.textContent).toMatch(/^Session \d+ · \d{1,2} [A-Z][a-z]{2} · \d\d:\d\d:\d\d$/)
    for (const row of rowsOf(root)) expect(cls(row, 'tm-task-time')[0]!.textContent).toMatch(/^\d\d:\d\d$/)
  })
})

describe('Tasks settled by one source', () => {
  const words = {
    mark: 'Tasks settled by your own mark',
    logs: 'Tasks settled by tests, commits and corrections',
    judge: 'Tasks settled by the judge',
    open: 'Tasks not settled, left out of the score',
  }
  const data = JudgeFixture.data('passed')
  const { by, counts } = data.judge.tasks!

  test('?settled= keeps exactly the tasks the Judge page counts, and the context line names them', () => {
    for (const kind of ['mark', 'logs', 'judge', 'open'] as const) {
      const root = renderAt(`#work/tasks?settled=${kind}`, data)
      const keys = rowsOf(root).map((r) => r.attributes['data-task']!).sort()
      expect(keys).toEqual(Object.keys(by).filter((k) => by[k] === kind).sort())
      expect(keys.length).toBe(counts[kind])
      expect(cls(root, 'tm-tasks-context')[0]!.textContent).toContain(words[kind])
      // no step is picked out by who settled the task
      expect(root.textContent).not.toContain('highlighted below')
    }
  })

  test('it narrows together with the other filters, and clearing shows every task again', () => {
    const root = renderAt('#work/tasks?settled=logs&filter=failed', data)
    const failed = new Set(data.events.filter((e) => e.outcome.status === 'fail').map(keyOf))
    for (const r of rowsOf(root)) expect([by[r.attributes['data-task']!], failed.has(r.attributes['data-task']!)]).toEqual(['logs', true])
    nodes(root, 'button', 'clear-context')[0]!.dispatch('click')
    expect(rowsOf(root).length).toBe(Object.keys(by).length)
  })

  test('an unknown value is ignored; without the data nothing is shown as settled', () => {
    expect(rowsOf(renderAt('#work/tasks?settled=nobody', data)).length).toBe(Object.keys(by).length)
    const root = renderAt('#work/tasks?settled=logs', JudgeFixture.data('no-tasks'))
    expect(rowsOf(root).length).toBe(0)
    expect(cls(root, 'tm-tasks-context')[0]!.textContent).toContain('not measured')
  })
})
