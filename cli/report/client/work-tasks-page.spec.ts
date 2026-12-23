import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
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
  test('renders board 08 pill bar with exact counts, search input, task rows, and footer hint at #work/tasks', () => {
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

    const search = all(root, (n) => n.nodeName === 'input' && n.attributes['data-control'] === 'task-search')[0]
    expect(search).toBeDefined()
    expect(search.attributes.placeholder).toBe('Search prompts, files, commands')

    expect(cls(root, 'tm-task-row').length).toBeGreaterThan(0)
    expect(root.textContent).toContain('Each task is one line, with its task time: from your prompt to the next one, pauses included. Open it for its events; open an event for every recorded field.')
    expect(OldTabScan.find(serialize(root))).toEqual([])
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
    const rows = cls(root, 'tm-task-row')
    expect(rows.length).toBe(3)
    for (const row of rows) {
      expect(row.textContent).toContain('Correction')
    }
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('search input filters tasks and shows empty state with Clear filter button when nothing matches', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks', data)
    const search = all(root, (n) => n.nodeName === 'input' && n.attributes['data-control'] === 'task-search')[0]

    search.value = 'one cent'
    search.dispatch('input')
    expect(cls(root, 'tm-task-row').length).toBe(1)
    expect(root.textContent).toContain('fix totals off by one cent for three items')

    search.value = 'zzzz-no-such-task-9999'
    search.dispatch('input')
    expect(cls(root, 'tm-task-row').length).toBe(0)
    expect(root.textContent).toContain('No tasks match this filter.')

    const clearBtn = all(root, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'clear-filter')[0]
    expect(clearBtn).toBeDefined()
    clearBtn.dispatch('click')
    expect(cls(root, 'tm-task-row').length).toBeGreaterThan(1)
  })

  test('expanding a task shows event rows linking to #work/event/<id>', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/tasks', data)
    const rows = cls(root, 'tm-task-row')
    const secondToggle = all(rows[1], (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'task-toggle')[0]
    expect(secondToggle.attributes['aria-expanded']).toBe('false')
    secondToggle.dispatch('click')
    expect(secondToggle.attributes['aria-expanded']).toBe('true')
    const links = all(rows[1], (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/event/'))
    expect(links.length).toBeGreaterThan(0)
    expect(links[0].attributes.href).toMatch(/^#work\/event\/.+/)
  })

  test('supports ?agent=<id>, ?task=<id>, ?step=<name>, and ?event=<id> redirect query params', () => {
    const data = makeReportFixture()
    const agentEv = data.events.find((e) => e.actor.agent_id)!
    const agentRoot = renderAt(`#work/tasks?agent=${encodeURIComponent(agentEv.actor.agent_id!)}`, data)
    expect(cls(agentRoot, 'tm-task-row').length).toBe(1)

    const taskKey = `${data.events[0].session_id}/${data.events[0].task_id}`
    const taskRoot = renderAt(`#work/tasks?task=${encodeURIComponent(taskKey)}`, data)
    expect(cls(taskRoot, 'tm-task-row').length).toBe(1)
    const toggle = all(taskRoot, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'task-toggle')[0]
    expect(toggle.attributes['aria-expanded']).toBe('true')

    const stepRoot = renderAt('#work/tasks?step=Run%20tests', data)
    expect(cls(stepRoot, 'tm-task-row').length).toBeGreaterThan(0)

    const target = data.events[2]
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
    const root = renderAt('#work/tasks', makeReportFixture({ events }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('event rows read in plain words: a model turn is the agent\'s reply, a stage move says so', () => {
    const root = renderAt('#work/tasks')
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
    const root = renderAt('#work/tasks')
    expect(root.textContent).toMatch(/you answered after \d+m/)
  })

  test('each task names its day and its session, as Findings does', () => {
    const root = renderAt('#work/tasks')
    const heads = cls(root, 'tm-task-when').map((n) => n.textContent)
    expect(heads.length).toBeGreaterThan(0)
    expect(heads[0]).toMatch(/^\d{1,2} [A-Z][a-z]{2} · Session \d+$/)
  })
})
