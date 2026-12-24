import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { Conformance } from '../../../hooks/process/conformance/conformance'
import { ChecksView } from '../../viewer/client/checks-view'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { EvidenceModel } from './evidence-model'
import { PrimaryFix } from './mistakes/primary-fix'
import type { PageContext } from './page-registry'
import { ProblemsEvidencePage } from './problems-evidence-page'
import { ReportState } from './report-state'
import { ReportShell } from './report-shell'
import { ListMemory } from './ui/templates/list-memory'
import { EVIDENCE_V093_WORDS as W } from './words/evidence-v093-words'
import { PROBLEMS_WORDS } from './words/problems-words'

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

  const panelText = (root: FakeNode): string => cls(root, 'tm-side-panel')[0].textContent
  const links = (root: FakeNode, href: string): FakeNode[] => all(root, (n) => n.nodeName === 'a' && n.attributes.href === href)

  /** the fixture has no mode for a repeated step: lend it one */
  const withLoopMode = () => {
    const [first, ...rest] = makeReportFixture().failureModes
    return makeReportFixture({ failureModes: [{ ...first, id: 'loop', name: 'Repeated failing step' }, ...rest] })
  }

  test('a finding\'s panel keeps the old page detail: what would help, how it was computed, the events behind it', () => {
    const data = withLoopMode()
    const help = PrimaryFix.of(data.failureModes.find((m) => m.id === 'loop')!.fixOptions)!.summary
    const root = renderAt('#problems/evidence?tag=loop&more=finding', data)
    const text = panelText(root)
    for (const part of [W.paneHelp, help, W.whatItIs, W.howComputed, 'Rule: detected loop from recorded process events', W.eventsBehind, W.openInTasks]) expect(text).toContain(part)
    const loop = items(data).find((i) => i.kind === 'loop')!
    expect(links(root, `#work/tasks?ids=${encodeURIComponent(loop.eventIds.join(','))}`).length).toBe(1)
    expect(links(root, `#work/event/${encodeURIComponent(loop.eventIds[0])}`).length).toBeGreaterThan(0)
  })

  test('what would help is the fix Mistakes leads with, never one that is not built while another works', () => {
    const [first] = makeReportFixture().failureModes
    const [hook, line, guard] = first!.fixOptions
    // the order of the real catalogue for a repeated step: the planned guard first
    const options = [{ ...guard!, rank: 1, planned: true, summary: 'Blocks the third run.' }, { ...line!, rank: 2, planned: false, summary: 'Asks the agent to stop.' }]
    const help = (fixOptions: typeof options): string => panelText(renderAt('#problems/evidence?tag=loop&more=finding', makeReportFixture({ failureModes: [{ ...first!, id: 'loop', fixOptions }] })))
    expect(help(options)).toContain('Asks the agent to stop.')
    expect(help(options)).not.toContain('Blocks the third run.')
    expect(help([options[0]!])).toContain('Planned: Blocks the third run.')
    expect(hook!.planned).toBe(false)
  })

  test('a finding with a story links to it, and one without does not', () => {
    const root = renderAt('#problems/evidence?tag=loop', withLoopMode())
    expect(links(detail(root), '#problems/mistakes/loop').map((n) => n.textContent)).toEqual([W.openStory])
    const none = renderAt('#problems/evidence?tag=loop', makeReportFixture({ failureModes: [] }))
    expect(detail(none).textContent).not.toContain(W.openStory)
  })

  test('a failed call counted under another mode by its step links to that story', () => {
    const data = makeReportFixture()
    const call = items(data).find((i) => i.group === W.groups.blocked)!
    const [first] = data.failureModes
    const moded = makeReportFixture({ failureModes: [{ ...first, id: 'syntax_edit', stepIds: [call.eventId] }] })
    const root = renderAt(`#problems/evidence?item=${encodeURIComponent(call.id)}`, moded)
    expect(links(detail(root), '#problems/mistakes/syntax_edit').length).toBe(1)
  })

  test('the rules panel keeps the old pages\' counts and caveats', () => {
    const data = makeReportFixture()
    const found = items(data)
    const blocked = found.filter((i) => i.group === W.groups.blocked).length
    const text = panelText(renderAt('#problems/evidence?more=how', data))
    for (const part of [
      PROBLEMS_WORDS.findings.countLine(found.length, blocked, found.length - blocked),
      PROBLEMS_WORDS.findings.retryNote,
      PROBLEMS_WORDS.findings.sub,
      PROBLEMS_WORDS.findings.kindMeanings.loop,
      PROBLEMS_WORDS.findings.offTrackMeaning,
      'stopped or failed call',
      ChecksView.sentence(Conformance.of(data.events, data.config)),
    ]) expect(text).toContain(part)
  })

  test('each task that broke a rule shows its date', () => {
    const data = makeReportFixture()
    const rule = Conformance.of(data.events, data.config).find((r) => r.broken.length > 0)!
    const root = renderAt(`#problems/evidence/${rule.id}?tag=rules`, data)
    const rows = cls(detail(root), 'tm-breach-row')
    expect(rows.length).toBe(Math.min(50, rule.broken.length))
    expect(rows[0].textContent).toMatch(/\d{1,2} [A-Z][a-z]{2} \d\d:\d\d/)
  })

  test('a clean project keeps the rules, the guards and the audit under the empty-state line', () => {
    const events = makeReportFixture().events.filter((e) => e.event_type === 'user_prompt').slice(0, 1)
    const data = makeReportFixture({ events, evidenceAudit: { shown: 1, total: 2, missing: ['Spend chart'] } })
    expect(items(data).length).toBe(0)
    const root = renderAt('#problems/evidence?more=how', data)
    expect(root.textContent).toContain(W.emptyTitle)
    expect(root.textContent).toContain(W.emptyBody(1))
    expect(groupsOf(root).map(tagOf)).toEqual([W.rulesTag])
    expect(cls(root, 'tm-t3-item').length).toBe(Conformance.rules(data.config).length)
    for (const part of ['Guards', 'Spend chart']) expect(panelText(root)).toContain(part)
  })

  test('a group shows 5 rows, then the rest behind one link', () => {
    const found = items()
    const top = EvidenceModel.groups(found).slice(1).sort((a, b) => b.count - a.count)[0]
    expect(top.count).toBeGreaterThan(5)
    const root = renderAt('#problems/evidence')
    expect(cls(groupsOf(root)[0], 'tm-t3-item').length).toBe(5)
    expect(cls(groupsOf(root)[0], 'tm-more-rows')[0].textContent).toBe(`Show the other ${top.count - 5} ›`)
  })

  test('the old filter names friction and off_track open a group', () => {
    expect(openTags(renderAt('#problems/evidence?tag=friction'))).toEqual([W.groups.blocked])
    ListMemory.clear()
    expect(openTags(renderAt('#problems/evidence?tag=off_track'))).toEqual([W.groups.offTrack])
  })

  test('the answer and the bar stay true at the edges', () => {
    expect(W.answer(3, 1, 'blocked calls')).toBe('3 findings, no two of one kind.')
    expect(W.barHint('Rework', 1, 1000)).toBe('Rework: 1 of 1,000 findings, under 1% of all findings.')
  })

  test('at #problems/evidence the Evidence section is active and the page content is present', () => {
    const root = renderAt('#problems/evidence')
    const active = cls(root, 'tm-section-link').filter((a) => a.attributes['aria-current'] === 'page').map((a) => a.textContent)
    expect(active).toEqual(['Evidence'])
    expect(root.textContent).toContain('What exactly was flagged?')
    expect(root.textContent).toContain('Where does it happen?')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('hostile text in a step, a session name and a fix stays text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const events = base.events.map((e) => ({ ...e, intent: hostile, command_sub: hostile, file_paths: [hostile] }))
    const [first] = base.failureModes
    const failureModes = ['loop', 'tool_error', 'rework'].map((id) => ({ ...first!, id, name: hostile, fixOptions: first!.fixOptions.map((o) => ({ ...o, summary: hostile })) }))
    const data = makeReportFixture({ events, failureModes, sessionNames: Object.fromEntries(events.map((e) => [e.session_id, hostile])) })
    for (const hash of ['#problems/evidence?tag=loop&more=finding', '#problems/evidence?tag=friction&more=finding', '#problems/evidence?tag=rules']) {
      const root = renderAt(hash, data)
      expect(all(root, (n) => ['script', 'img'].includes(n.nodeName.toLowerCase())).length).toBe(0)
      expect(root.textContent).toContain(hostile)
    }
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
    expect(cls(host, 'tm-t3-item').length).toBe(Conformance.rules(data.config).length)
  })
})
