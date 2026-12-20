import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { WorkHelpersPage } from './work-helpers-page'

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
    .register('work', 'helpers', (host, ctx) => WorkHelpersPage.render(host, ctx))
    .register('work', 'agent', (host, ctx) => WorkHelpersPage.render(host, ctx, ctx.route.id))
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
  g.location = { hash: '#work/helpers' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('WorkHelpersPage', () => {
  test('renders 5 KPIs, table columns, timeline bars, and selected agent detail at #work/helpers', () => {
    const root = renderAt('#work/helpers')
    const kpis = cls(root, 'tm-kpi')
    expect(kpis.length).toBe(5)
    expect(kpis[0].textContent).toContain('3')
    expect(kpis[0].textContent).toContain('agent runs')
    expect(kpis[1].textContent).toContain('output tokens by agents')
    expect(kpis[2].textContent).toContain('share of all output')
    expect(kpis[3].textContent).toContain('agent time, summed')
    expect(kpis[4].textContent).toContain('most output, from implementer')

    for (const col of ['Agent task', 'Type', 'Model', 'Span', 'Calls', 'Output', 'New input', 'Cache read']) {
      expect(root.textContent).toContain(col)
    }

    expect(cls(root, 'tm-agent-row').length).toBe(3)
    expect(cls(root, 'tm-agent-bar').length).toBe(3)
    expect(root.textContent).toContain('Spawned by main at event')
    expect(root.textContent).toContain('returned its report')
    const openLink = all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/tasks?agent='))[0]
    expect(openLink).toBeDefined()
    expect(openLink.textContent).toMatch(/^Open its \d+ events? ›$/)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('selects the agent specified by #work/agent/<id>', () => {
    const data = makeReportFixture()
    const targetReturn = data.events.filter((e) => e.event_type === 'agent_return')[1]
    const agentId = targetReturn.agent_id!
    const root = renderAt(`#work/agent/${encodeURIComponent(agentId)}`, data)
    const detail = cls(root, 'tm-agent-detail')[0]
    expect(detail).toBeDefined()
    expect(detail.textContent).toContain(agentId.slice(0, 8))
    const openLink = all(detail, (n) => n.nodeName === 'a' && n.attributes.href === `#work/tasks?agent=${encodeURIComponent(agentId)}`)[0]
    expect(openLink).toBeDefined()
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('handles zero helper agent runs cleanly with no NaN', () => {
    const base = makeReportFixture()
    const events = base.events.filter((e) => e.event_type !== 'agent_spawn' && e.event_type !== 'agent_return' && !e.actor.agent_id)
    const root = renderAt('#work/helpers', makeReportFixture({ events }))
    expect(root.textContent).toContain('No helper agent runs in the selected sessions.')
    expect(root.textContent).not.toContain('NaN')
  })

  test('shows not-found message for unknown #work/agent/<id>', () => {
    const root = renderAt('#work/agent/no-such-agent', makeReportFixture())
    expect(root.textContent).toContain('Agent not found in the selected sessions.')
  })

  test('renders hostile agent description strictly as literal text', () => {
    const hostile = '<script>alert(1)</script>"><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const events = base.events.map((e) => (e.agent_id ? { ...e, agent_task: hostile, intent: hostile } : e))
    const root = renderAt('#work/helpers', makeReportFixture({ events }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })
})
