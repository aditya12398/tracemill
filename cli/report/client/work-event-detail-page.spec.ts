import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { WorkEventDetailPage } from './work-event-detail-page'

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
  g.location = { hash: '#work/event/x' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('WorkEventDetailPage', () => {
  test('renders split trace and all 6 metadata sections with exact board 11 labels', () => {
    const data = makeReportFixture()
    const target = data.events.find((e) => e.event_type === 'context_loss')!
    const root = renderAt(`#work/event/${encodeURIComponent(target.id)}`, data)

    const sectionTitles = cls(root, 'tm-event-section-title').map((n) => n.textContent)
    expect(sectionTitles).toEqual(['When and where', 'Who', 'What', 'Why', 'Result', 'Cost'])

    for (const label of [
      'Timestamp', 'Run', 'Session', 'Task', 'Case', 'Stage', 'Source',
      'Actor', 'Model',
      'Raw tool', 'Command', 'Files', 'Activity (mapped)',
      'Intent', 'Decision',
      'Outcome', 'Duration', 'Commit',
      'Tokens',
    ]) {
      expect(root.textContent).toContain(label)
    }

    expect(root.textContent).toContain('approximate: no')
    expect(root.textContent).toContain('out  ·')
    expect(root.textContent).toContain('new input  ·')
    expect(root.textContent).toContain('cache read')
    expect(root.textContent).toContain('source line unavailable')
    expect(root.textContent).toContain('trace breaks here')
    expect(root.textContent).toContain('Context loss events show as a break in the trace')
    expect(cls(root, 'tm-trace-break').length).toBeGreaterThan(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('displays src_file@src_offset evidence ref when present on event (E-03)', () => {
    const base = makeReportFixture()
    const target = { ...base.events[1], src_file: 'demo-1.jsonl', src_offset: 4096 }
    const events = base.events.map((e, i) => (i === 1 ? target : e))
    const root = renderAt(`#work/event/${encodeURIComponent(target.id)}`, makeReportFixture({ events }))
    expect(root.textContent).toContain('demo-1.jsonl@4096')
    expect(root.textContent).not.toContain('source line unavailable')
  })

  test('disables Previous event at start of task and Next event at end of task, and navigates when enabled', () => {
    const data = makeReportFixture()
    const firstSession = data.events[0].session_id
    const firstTask = data.events[0].task_id
    const taskEvents = data.events.filter((e) => e.session_id === firstSession && e.task_id === firstTask)
    expect(taskEvents.length).toBeGreaterThan(2)

    const startRoot = renderAt(`#work/event/${encodeURIComponent(taskEvents[0].id)}`, data)
    const startPrev = all(startRoot, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'prev-event')[0]
    const startNext = all(startRoot, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'next-event')[0]
    expect(startPrev.attributes.disabled).toBeDefined()
    expect(startNext.attributes.disabled).toBeUndefined()

    startNext.dispatch('click')
    expect((g.location as { hash: string }).hash).toBe(`#work/event/${encodeURIComponent(taskEvents[1].id)}`)

    const endRoot = renderAt(`#work/event/${encodeURIComponent(taskEvents[taskEvents.length - 1].id)}`, data)
    const endPrev = all(endRoot, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'prev-event')[0]
    const endNext = all(endRoot, (n) => n.nodeName === 'button' && n.attributes['data-control'] === 'next-event')[0]
    expect(endPrev.attributes.disabled).toBeUndefined()
    expect(endNext.attributes.disabled).toBeDefined()
  })

  test('shows not-found message for unknown event id', () => {
    const root = renderAt('#work/event/does-not-exist', makeReportFixture())
    expect(root.textContent).toContain('Event not found in the selected sessions.')
  })

  test('renders hostile field text strictly as literal text', () => {
    const hostile = '<script>alert(1)</script>"><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const target = {
      ...base.events[0],
      intent: hostile,
      command_head: hostile,
      file_paths: [hostile],
      commit_sha: hostile,
      decision: { question: hostile, options: [hostile], choice: hostile },
    }
    const events = base.events.map((e, i) => (i === 0 ? target : e))
    const root = renderAt(`#work/event/${encodeURIComponent(target.id)}`, makeReportFixture({ events }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('a git commit with no sha recorded reads as a commit, not as none', () => {
    const base = makeReportFixture()
    const target = { ...base.events[1], event_type: 'tool_call' as const, raw_tool: 'Bash', command_head: 'git', command_sub: 'commit', commit_sha: '' }
    const events = base.events.map((e, i) => (i === 1 ? target : e))
    const root = renderAt(`#work/event/${encodeURIComponent(target.id)}`, makeReportFixture({ events }))
    expect(root.textContent).toContain('commit (no sha recorded)')
  })
})
