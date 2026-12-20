import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsFindingsPage } from './problems-findings-page'
import { ReportShell } from './report-shell'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] =>
  all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  store = new Map()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  }
  g.location = { hash: '#problems/findings' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('problems', 'findings', (host, ctx) => ProblemsFindingsPage.render(host, ctx))
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('ProblemsFindingsPage', () => {
  test('renders filter pills, friction summary, Why is this here panel, and Evidence audit', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/findings', data)
    const text = root.textContent

    expect(text).toContain('All ')
    expect(text).toContain('Friction ')
    expect(text).toContain('Rework ')
    expect(text).toContain('Loop ')
    expect(text).toContain('Off track ')
    expect(text).toContain('High cost ')
    expect(text).toContain('permission denials')
    expect(text).toContain('hook blocks')
    expect(text).toContain('tool errors')
    expect(text).toContain('Found by a rule on each recorded event, not guessed.')
    expect(text).toContain('Why is this here?')
    expect(text).toContain('What it is')
    expect(text).toContain('How it was computed')
    expect(text).toContain('Events behind it')
    expect(text).toContain('Open in Tasks')
    expect(text).toContain('Evidence audit')
    expect(text).toContain('11 of 12 viewer blocks show their evidence.')
    expect(text).toContain('Usage cost estimate: no evidence yet. Logged as work item.')
    expect(all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/event/')).length).toBeGreaterThanOrEqual(1)
  })

  test('never includes retry friction kind anywhere even when present in events', () => {
    const base = makeReportFixture()
    const retryEvent = {
      ...base.events[0],
      id: 'retry-ev-1',
      event_type: 'friction' as const,
      friction_kind: 'retry' as const,
      raw_tool: 'Bash',
      command_head: 'pytest',
      intent: 'retried step',
      outcome: { status: 'fail' as const },
    }
    const data = makeReportFixture({ events: [...base.events, retryEvent] })
    const root = renderAt('#problems/findings', data)
    const rows = cls(root, 'tm-finding-row')
    for (const row of rows) {
      expect(row.attributes['data-friction-kind']).not.toBe('retry')
      expect(row.textContent.toLowerCase()).not.toContain('retry')
    }
    expect(all(root, (n) => n.attributes['data-friction-kind'] === 'retry').length).toBe(0)
  })

  test('supports ?axis=focus filter from Score radar clicks', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/findings?axis=focus', data)
    expect(root.textContent).toContain('focus')
    expect(root.textContent).toContain('Clear filter')
  })

  test('shows clean zero-friction message with no retry label when no friction events exist', () => {
    const base = makeReportFixture()
    const noFriction = base.events.filter((e) => e.event_type !== 'friction')
    const data = makeReportFixture({ events: noFriction })
    const root = renderAt('#problems/findings', data)
    expect(root.textContent).toContain('No friction events found in the selected sessions.')
    expect(cls(root, 'tm-finding-row').length).toBe(0)
  })

  test('caps initial rows at 7 and expands with Show all button', () => {
    const base = makeReportFixture()
    const extra = Array.from({ length: 10 }, (_, i) => ({
      ...base.events[0],
      id: `fr-${i}`,
      ts: Date.UTC(2026, 11, 15, 9, i, 0),
      event_type: 'friction' as const,
      friction_kind: (i % 3 === 0 ? 'permission_denial' : i % 3 === 1 ? 'hook_block' : 'tool_error') as 'permission_denial' | 'hook_block' | 'tool_error',
      raw_tool: 'Bash',
      command_head: `cmd-${i}`,
      intent: `reason-${i}`,
      outcome: { status: 'fail' as const },
    }))
    const data = makeReportFixture({ events: [...base.events, ...extra] })
    const root = renderAt('#problems/findings', data)
    expect(cls(root, 'tm-finding-row').length).toBe(7)
    const showAll = all(root, (n) => n.nodeName === 'button' && n.textContent.includes('Show all'))[0]
    expect(showAll).toBeDefined()
    showAll.dispatch('click')
    expect(cls(root, 'tm-finding-row').length).toBeGreaterThanOrEqual(10)
  })

  test('escapes hostile HTML in command head and reason', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const data = makeReportFixture({
      events: [
        ...base.events,
        {
          ...base.events[0],
          id: 'hostile-fr',
          event_type: 'friction' as const,
          friction_kind: 'permission_denial' as const,
          raw_tool: 'Bash',
          command_head: hostile,
          intent: hostile,
          outcome: { status: 'fail' as const },
        },
      ],
    })
    const root = renderAt('#problems/findings', data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('passes OldTabScan with zero hits', () => {
    const root = renderAt('#problems/findings')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })
})
