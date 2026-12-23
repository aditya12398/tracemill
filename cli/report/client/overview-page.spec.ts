import type { Fact, FactId } from '../facts/fact'
import { FactCatalogue } from '../facts/fact-catalogue'
import { FactTemplate } from '../facts/fact-template'
import { FactWords } from './words/fact-words'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { OverviewPage } from './overview-page'
import { ReportShell } from './report-shell'
import { OVERVIEW_V1_WORDS } from './words/overview-v1-words'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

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
  const doc = new FakeDocument(['app'])
  const docEl = new FakeNode('html')
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = docEl
  g.document = doc
  g.localStorage = { getItem: () => null, setItem: () => {} }
  g.location = { hash: '#overview' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderOverview(data = makeReportFixture()): FakeNode {
  const pages = DefaultPages.create().register('overview', 'main', OverviewPage.render)
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('OverviewPage', () => {
  test('one screen: score and headline with actions, the top three problems with fixes, the strip and every tool call; zero old tab names', () => {
    const root = renderOverview()

    expect(all(root, (n) => n.attributes['data-block-id'] === 'overview.headline')).toHaveLength(1)
    // the score is the big number with its anchor; the h2 is the loop sentence beside it
    expect(cls(root, 'tm-ov-big')[0].textContent).toBe('72')
    expect(cls(root, 'tm-ov-anchor')[0].textContent).toContain('out of 100')
    expect(all(root, (n) => n.nodeName === 'h2')[0].textContent).toBe("The agent's biggest loop is test, fix, test again, at 16% of the agent's step time." /* the agent's step time is all logged time except waiting for you (your prompts and your answers): the same base as Cost */)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Copy as text for an AI chat')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Download .md')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Steps as CSV')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Steps for process-mining tools (XES)')).toHaveLength(1)

    const top = all(root, (n) => n.attributes['data-block-id'] === 'overview.attention')
    expect(top).toHaveLength(1)
    const rows = cls(top[0], 'tm-otp-row')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThanOrEqual(3)
    // a pattern row links to its cause; a broken-rule row links to the rules
    for (const r of rows) expect(all(r, (n) => n.nodeName === 'a')[0].attributes.href).toMatch(/^#problems\/(causes\/|rules)/)
    expect(all(top[0], (n) => n.nodeName === 'a' && n.attributes.href === '#problems/causes')).toHaveLength(1)

    expect(cls(root, 'tm-ocf')).toHaveLength(1)
    // what left the Overview to keep it to one screen: number tiles, sub-tabs, answer rows, radar, Go deeper
    expect(cls(root, 'tm-kpi')).toHaveLength(0)
    expect(all(root, (n) => n.attributes.role === 'tab' && (n.attributes['data-subtab'] ?? '') !== '')).toHaveLength(0)
    expect(cls(root, 'tm-answers')).toHaveLength(0)
    expect(all(root, (n) => n.attributes['data-block-id'] === 'overview.radar')).toHaveLength(0)
    expect(all(root, (n) => n.attributes['data-block-id'] === 'overview.deeper')).toHaveLength(0)

    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('every block on the page says what it means (data-evidence-meaning)', () => {
    const root = renderOverview(makeReportFixture({ events: DemoData.build().events }))
    const blocks = all(root, (n) => typeof n.attributes['data-block-id'] === 'string')
    expect(blocks.length).toBeGreaterThanOrEqual(3)
    for (const block of blocks) {
      expect((block.attributes['data-evidence-meaning'] ?? '').trim().length).toBeGreaterThan(0)
    }
  })

  test('renders hostile HTML in caseName, failureModes, and stage names literally without injected elements', () => {
    const hostile = '<script>alert(1)</script><svg onload=alert(1)><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const events = base.events.map((e, i) => (i === 0 ? { ...e, stage: hostile } : e))
    const data = makeReportFixture({
      caseName: hostile,
      events,
      failureModes: [
        {
          ...base.failureModes[0],
          name: hostile,
          summary: hostile,
        },
      ],
    })
    const root = renderOverview(data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script')).toHaveLength(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img')).toHaveLength(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'svg')).toHaveLength(1) // the process strip; an injected svg would make 2
    expect(root.textContent).toContain(hostile)
  })

  test('uses CSS variables only (no hard-coded light hex colors) and no innerHTML or network calls', async () => {
    const files = [
      await Bun.file(`${import.meta.dir}/overview-page.ts`).text(),
      await Bun.file(`${import.meta.dir}/overview-model.ts`).text(),
      await Bun.file(`${import.meta.dir}/words/overview-words.ts`).text(),
    ]
    for (const src of files) {
      expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/)
      expect(src).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon/)
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    }
  })
})
describe('OverviewPage v1 rework', () => {
  const demo = DemoData.build()
  const withLoop = (): FakeNode => renderOverview(makeReportFixture({ events: demo.events }))

  test('headline names the loop when the flow has a loop band, and the strip comes before the tool-call field', () => {
    const root = withLoop()
    const h2 = all(root, (n) => n.nodeName === 'h2')[0].textContent
    expect(h2).toContain("The agent's biggest loop is test, fix, test again")
    const text = serialize(root)
    expect(text.indexOf('tm-ofs-svg')).toBeGreaterThan(-1)
    expect(text.indexOf('tm-ofs-svg')).toBeLessThan(text.indexOf('tm-ocf'))
  })

  test('with no real loop the headline says where the time went, and the score still shows', () => {
    const events = demo.events.map((e) => (e.outcome.status === 'fail' ? { ...e, outcome: { ...e.outcome, status: 'ok' as const } } : e))
    const root = renderOverview(makeReportFixture({ events }))
    const h2 = all(root, (n) => n.nodeName === 'h2')[0].textContent
    expect(h2).toMatch(/^(Most of the agent's step time goes to|Its biggest share of the agent's step time goes to) \w+ing/)
    expect(h2).not.toContain('loop')
    expect(cls(root, 'tm-ov-big')[0].textContent).toBe('72')
    expect(serialize(root)).not.toContain('The test loop')
  })

  test('a loop under half the time is named with its share, never as "most"', () => {
    // requirement change (report facts): the share names its base, the agent's step time
    const e = FactCatalogue.entry('time.loopShare')
    const facts = new Map<FactId, Fact>([['time.loopShare', { id: 'time.loopShare', value: 31, unit: e.unit, base: e.base, n: 1, rule: e.rule, template: e.template }]])
    expect(FactTemplate.plain(FactWords.loopBiggest('test, fix, test again'), facts)).toBe("The agent's biggest loop is test, fix, test again, at 31% of the agent's step time.")
    expect(FactTemplate.plain(FactWords.loopBiggest('x'), facts)).not.toContain('Most')
  })

  test('without a loop band the old headline stays', () => {
    const reads = makeReportFixture().events.filter((e) => e.raw_tool === 'Read')
    expect(reads.length).toBeGreaterThan(0)
    const root = renderOverview(makeReportFixture({ events: reads }))
    expect(all(root, (n) => n.nodeName === 'h2')[0].textContent).toContain('Your harness scores 72 out of 100, up 6.')
    expect(serialize(root)).not.toContain('tm-ofs-svg')
  })

  test('the harness curve and the AI check live on their own pages, not on the one-screen Overview', () => {
    const judge = { ...makeReportFixture().judge, answers: { yes: 5, no: 2, unsure: 1 } }
    const root = renderOverview(makeReportFixture({ judge }))
    expect(cls(root, 'tm-dotfield')).toHaveLength(0)
    expect(cls(root, 'tm-answers-row')).toHaveLength(0)
    // the top tabs still reach both
    expect(all(root, (n) => n.nodeName === 'a' && String(n.attributes.href ?? '').startsWith('#harness')).length).toBeGreaterThan(0)
  })

})


describe('OverviewPage: shares name their total and what the rest is', () => {
  test('the strip says the total the shares are of, and what the remaining share is', () => {
    const text = renderOverview().textContent
    expect(text).toMatch(/Shares are of (\d+m )?\d+s, the agent's step time: all logged time except waiting for your prompt or your answer\./)
    expect(text).toMatch(/The rest of that time: thinking and replies \d+%, calls not drawn \d+%(, moving between stages and helper agents \d+%)?\./)
  })
})

describe('OverviewPage: the headline loop and the fix list are connected', () => {
  test('with a test loop, "Fix these first" says how the loop relates to the rows', () => {
    const text = renderOverview().textContent
    // the fixes come first; one short line after them says the loop is not listed and why
    // says why it is left out and when to care
    expect(text).toMatch(/Not listed: the test loop \(\d+% of the agent's step time\)\. It is how work gets from a failing test to a passing one, so it is not a mistake to fix; look at it if its share grows\./)
  })
})

describe('OverviewPage: a red dot says why it is red', () => {
  test('every red step on the strip says it failed or went back, in words under it', () => {
    const root = renderOverview()
    const red = all(root, (n) => (n.attributes.class ?? '') === 'tm-ofs-node loop')
    expect(red.length).toBeGreaterThan(0)
    for (const g of red) expect(g.textContent).toMatch(/failed|went back/)
  })
})

