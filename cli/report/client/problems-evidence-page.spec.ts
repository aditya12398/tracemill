import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsEvidencePage } from './problems-evidence-page'
import { ReportState } from './report-state'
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
  g.location = { hash: '#problems/evidence' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, DefaultPages.create())
  return root
}

describe('ProblemsEvidencePage', () => {
  test('renders the answer, the group tabs and the grouped list', () => {
    const root = renderAt('#problems/evidence')
    const text = root.textContent
    expect(text).toContain('What exactly was flagged, and why?')
    expect(text).toContain('findings in the last 30 days.')
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent.startsWith('All ')).length).toBe(1)
    expect(cls(root, 'tm-evidence-row').length).toBeGreaterThan(0)
    expect(cls(root, 'tm-evidence-group-head').length).toBeGreaterThan(0)
  })

  test('clicking a row updates the reading pane title', () => {
    const root = renderAt('#problems/evidence')
    const rows = cls(root, 'tm-evidence-row')
    expect(rows.length).toBeGreaterThanOrEqual(2)
    const pane = cls(root, 'tm-evidence-pane')[0]
    const before = pane.attributes['data-item-id']
    const target = rows[1]
    expect(target.attributes['data-item-id']).not.toBe(before)
    target.dispatch('click')
    const after = cls(root, 'tm-evidence-pane')[0]
    expect(after.attributes['data-item-id']).toBe(target.attributes['data-item-id'])
    expect(cls(after, 'tm-evidence-pane-title')[0].textContent).toBe(target.attributes['data-kind'])
  })

  test('?group=Blocked filters the list to blocked kinds', () => {
    const root = renderAt('#problems/evidence?group=Blocked')
    const rows = cls(root, 'tm-evidence-row')
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.attributes['data-group']).toBe('Blocked')
  })

  test('links to the rules page', () => {
    const root = renderAt('#problems/evidence')
    expect(all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#problems/rules').length).toBeGreaterThanOrEqual(1)
  })

  test('at #problems/evidence the Evidence section is active and the page content is present', () => {
    const root = renderAt('#problems/evidence')
    const active = cls(root, 'tm-section-link').filter((a) => a.attributes['aria-current'] === 'page').map((a) => a.textContent)
    expect(active).toEqual(['Evidence'])
    expect(root.textContent).toContain('What exactly was flagged, and why?')
    expect(root.textContent).toContain('Where does it happen?')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('no events gives "Nothing flagged." (page rendered directly, since the shell shows first-run for zero events)', () => {
    const data = makeReportFixture({ events: [] })
    g.location = { hash: '#problems/evidence' }
    const host = (g.document as FakeDocument).createElement('div')
    ProblemsEvidencePage.render(host as unknown as HTMLElement, {
      data,
      events: [],
      route: { tab: 'problems', section: 'evidence' },
      state: new ReportState(),
      navigate: () => {},
      rerender: () => {},
    })
    expect(host.textContent).toContain('Nothing flagged.')
    expect(host.textContent).toContain('No rule matched any of your 0 recorded steps.')
    expect(cls(host, 'tm-evidence-row').length).toBe(0)
  })
})
