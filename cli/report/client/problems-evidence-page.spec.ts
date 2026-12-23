import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { Conformance } from '../../../hooks/process/conformance/conformance'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { EvidenceModel } from './evidence-model'
import type { PageContext } from './page-registry'
import { ProblemsEvidencePage } from './problems-evidence-page'
import { ReportState } from './report-state'
import { ReportShell } from './report-shell'
import { ListMemory } from './ui/templates/list-memory'
import { EVIDENCE_V093_WORDS as W } from './words/evidence-v093-words'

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

const groupsOf = (root: FakeNode): FakeNode[] => cls(root, 'tm-t3-group')
const tagOf = (group: FakeNode): string => cls(group, 'tm-t3-tag')[0].textContent
const openTags = (root: FakeNode): string[] => groupsOf(root).filter((n) => 'open' in n.attributes).map(tagOf)
const selectedIn = (group: FakeNode): number => cls(group, 'tm-t3-item').findIndex((r) => r.attributes['aria-current'] === 'true')
const detail = (root: FakeNode): FakeNode => cls(root, 'tm-t3-detail')[0]

describe('ProblemsEvidencePage', () => {
  beforeEach(() => ListMemory.clear())

  const items = (data = makeReportFixture()) => EvidenceModel.items({ data, events: data.events } as PageContext)

  test('groups by kind of problem with count', () => {
    const root = renderAt('#problems/evidence')
    const found = items()
    const groups = groupsOf(root).filter((n) => tagOf(n) !== W.rulesTag)
    const counts = groups.map((n) => Number(cls(n, 'tm-t3-count')[0].textContent))
    expect(counts.reduce((a, b) => a + b, 0)).toBe(found.length)
    expect(counts).toEqual([...counts].sort((a, b) => b - a))
    expect(groups.length).toBe(new Set(found.map((i) => i.group)).size)
    expect(cls(root, 'tm-answer-q')[0].textContent).toBe('What exactly was flagged?')
    expect(cls(root, 'tm-answer-h')[0].textContent).toStartWith(`${found.length} findings. ${counts[0]} of them are `)
    expect(cls(root, 'tm-evd-seg').length).toBe(groups.length)
  })

  test('the page borrows no class that another style sheet already claims', () => {
    const root = renderAt('#problems/evidence')
    const classes = (n: FakeNode): string[] => (n.attributes.class ?? '').split(' ')
    const own = [...cls(root, 'tm-evd-bar'), ...cls(root, 'tm-evd')].flatMap((n) => all(n, () => true)).flatMap(classes)
    expect(own.length).toBeGreaterThan(0)
    expect(own).not.toContain('muted')
    expect(own).not.toContain('tm-ev-detail')
  })

  test('rules are one group', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/evidence?tag=rules', data)
    const rules = groupsOf(root).filter((n) => tagOf(n) === W.rulesTag)
    expect(rules.length).toBe(1)
    expect(groupsOf(root).at(-1)).toBe(rules[0])
    const all = Conformance.of(data.events, data.config)
    expect(cls(rules[0], 'tm-t3-item').length).toBe(all.length)
    expect(openTags(root)).toEqual([W.rulesTag])
    expect(selectedIn(rules[0])).toBe(0)
    expect(detail(root).textContent).toContain(all[0].name)
  })

  test('a rule id in the address picks that rule', () => {
    const root = renderAt('#problems/evidence/stop-after-two-failures?tag=rules')
    const rule = Conformance.of(makeReportFixture().events, makeReportFixture().config).find((r) => r.id === 'stop-after-two-failures')!
    expect(cls(detail(root), 'tm-evd-title')[0].textContent).toBe(rule.name)
  })

  test('?tag=loop opens the loop group', () => {
    expect(items().some((i) => i.kind === 'loop')).toBe(true)
    const root = renderAt('#problems/evidence?tag=loop')
    expect(openTags(root)).toEqual([W.groups.loops])
    expect(selectedIn(groupsOf(root).find((n) => tagOf(n) === W.groups.loops)!)).toBe(0)
  })

  test('a row link picks that finding and shows what was recorded', () => {
    const first = renderAt('#problems/evidence')
    const rows = cls(first, 'tm-t3-item')
    const root = renderAt(rows[1].attributes.href)
    expect(cls(root, 'tm-t3-item').find((r) => r.attributes['aria-current'] === 'true')!.textContent).toBe(rows[1].textContent)
    const text = detail(root).textContent
    for (const part of [W.paneRule, W.paneEvent, 'times', 'sessions']) expect(text).toContain(part)
    expect(cls(detail(root), 'tm-hint').map((n) => n.textContent)).toEqual([W.timesHint, W.sessionsHint])
    expect(all(detail(root), (n) => n.nodeName === 'a' && n.attributes.href.startsWith('#work/event/')).length).toBe(1)
  })

  test('one finding reads "time", not "times"', () => {
    const root = renderAt('#problems/evidence?tag=high_cost')
    expect(cls(detail(root), 'tm-num-label').map((n) => n.textContent)).toEqual(['time', 'sessions'])
  })

  test('the panel holds the rules, what each checks, and the guards', () => {
    const root = renderAt('#problems/evidence?more=how')
    const panel = cls(root, 'tm-side-panel')[0].textContent
    expect(panel).toContain('How the rules work')
    expect(panel).toContain('Guards')
    expect(panel).toContain(W.footnote)
  })

  test('page is locked and the list scrolls on its own', () => {
    const root = renderAt('#problems/evidence')
    expect(cls(root, 'tm-locked').length).toBe(1)
    expect(cls(root, 'tm-scroll-own').map((n) => n.attributes.class)).toEqual(['tm-t3-list tm-scroll-own'])
  })

  test('detail stays in view when the list scrolls', () => {
    const root = renderAt('#problems/evidence')
    const list = cls(root, 'tm-t3-list')[0]
    expect(cls(list, 'tm-t3-detail').length).toBe(0)
    expect(cls(root, 'tm-t3-detail').length).toBe(1)
  })

  test('at #problems/evidence the Evidence section is active and the page content is present', () => {
    const root = renderAt('#problems/evidence')
    const active = cls(root, 'tm-section-link').filter((a) => a.attributes['aria-current'] === 'page').map((a) => a.textContent)
    expect(active).toEqual(['Evidence'])
    expect(root.textContent).toContain('What exactly was flagged?')
    expect(root.textContent).toContain('Where does it happen?')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('the old findings and rules pages are not registered', () => {
    const pages = DefaultPages.create()
    expect(pages.get('problems', 'findings')).toBeUndefined()
    expect(pages.get('problems', 'rules')).toBeUndefined()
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
    expect(cls(host, 'tm-t3-item').length).toBe(0)
  })
})
