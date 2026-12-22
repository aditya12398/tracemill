import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { OverviewPage } from './overview-page'
import { ReportShell } from './report-shell'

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
  test('renders headline, actions, 5 KPI links, sub-tabs, radar, and Go deeper links with zero old tab names', () => {
    const root = renderOverview()

    expect(all(root, (n) => n.attributes['data-block-id'] === 'overview.headline')).toHaveLength(1)
    // the score is the big number with its anchor; the h2 is the loop sentence beside it
    expect(cls(root, 'tm-ov-big')[0].textContent).toBe('72')
    expect(cls(root, 'tm-ov-anchor')[0].textContent).toContain('out of 100')
    expect(all(root, (n) => n.nodeName === 'h2')[0].textContent).toBe('Most of its time goes to one loop: test, fix, test again.')
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Copy for an LLM')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Download .md')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'CSV')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'XES')).toHaveLength(1)

    const kpiLinks = cls(root, 'tm-kpi')
    expect(kpiLinks).toHaveLength(5)
    expect(kpiLinks.map((a) => a.attributes.href)).toEqual([
      '#score',
      '#work/tasks',
      '#work/tasks?filter=correction',
      '#problems/findings?kind=friction',
      '#compare/cost',
    ])

    expect(all(root, (n) => n.textContent === 'Click a number to see what is behind it.').length).toBeGreaterThan(0)

    const radarBlock = all(root, (n) => n.attributes['data-block-id'] === 'overview.radar')[0]
    expect(radarBlock).toBeDefined()
    expect(all(radarBlock, (n) => n.nodeName === 'svg')).toHaveLength(1)
    expect(radarBlock.textContent).toContain('5 of 6 axes scored')
    expect(all(radarBlock, (n) => n.nodeName === 'a' && n.attributes.href === '#score')).toHaveLength(1)

    const deeperLinks = all(root, (n) => n.attributes['data-block-id'] === 'overview.deeper')
      .flatMap((d) => all(d, (n) => n.nodeName === 'a'))
    expect(deeperLinks.map((a) => a.attributes.href)).toEqual([
      '#score',
      '#problems/findings',
      '#problems/causes',
      '#problems/files',
      '#work/tasks',
    ])

    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('switches between all 4 sub-tabs on click and marks every block with data-evidence-meaning', () => {
    const root = renderOverview()
    const getTabs = (): FakeNode[] => all(root, (n) => n.attributes.role === 'tab' && (n.attributes['data-subtab'] ?? '') !== '')
    expect(getTabs().map((t) => t.attributes['data-subtab'])).toEqual(['attention', 'stages', 'next', 'paths'])

    expect(all(root, (n) => n.attributes['data-block-id'] === 'overview.attention')).toHaveLength(1)
    expect(OldTabScan.find(serialize(root))).toEqual([])

    getTabs()[1].dispatch('click')
    const stagesBlock = all(root, (n) => n.attributes['data-block-id'] === 'overview.stages')
    expect(stagesBlock).toHaveLength(1)
    expect(all(stagesBlock[0], (n) => n.nodeName === 'a' && n.attributes.href === '#work/flow')).toHaveLength(1)
    expect(OldTabScan.find(serialize(root))).toEqual([])

    getTabs()[2].dispatch('click')
    const nextBlock = all(root, (n) => n.attributes['data-block-id'] === 'overview.next')
    expect(nextBlock).toHaveLength(1)
    expect(all(nextBlock[0], (n) => n.nodeName === 'a' && n.attributes.href === '#problems/causes').length).toBeGreaterThan(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])

    getTabs()[3].dispatch('click')
    const pathsBlock = all(root, (n) => n.attributes['data-block-id'] === 'overview.paths')
    expect(pathsBlock).toHaveLength(1)
    expect(all(pathsBlock[0], (n) => n.nodeName === 'a' && n.attributes.href === '#work/paths')).toHaveLength(1)
    expect(OldTabScan.find(serialize(root))).toEqual([])

    const blocks = all(root, (n) => typeof n.attributes['data-block-id'] === 'string')
    expect(blocks.length).toBeGreaterThanOrEqual(4)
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
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'svg')).toHaveLength(2) // radar and process strip; an injected svg would make 3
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

  test('headline names the loop when the flow has a loop band, and the strip comes before the answers', () => {
    const root = withLoop()
    const h2 = all(root, (n) => n.nodeName === 'h2')[0].textContent
    expect(h2).toContain('Most of its time goes to one loop')
    const text = serialize(root)
    expect(text.indexOf('tm-ofs-svg')).toBeGreaterThan(-1)
    expect(text.indexOf('tm-ofs-svg')).toBeLessThan(text.indexOf('tm-answers'))
  })

  test('without a loop band the old headline stays', () => {
    const reads = makeReportFixture().events.filter((e) => e.raw_tool === 'Read')
    expect(reads.length).toBeGreaterThan(0)
    const root = renderOverview(makeReportFixture({ events: reads }))
    expect(all(root, (n) => n.nodeName === 'h2')[0].textContent).toContain('Your harness scores 72 out of 100, up 6.')
    expect(serialize(root)).not.toContain('tm-ofs-svg')
  })

  test('harness row says Not measured yet without harness data and links to the growth page', () => {
    const root = renderOverview()
    const row = cls(root, 'tm-answers-row').find((r) => r.textContent.includes('Is my harness getting better?'))
    expect(row).toBeDefined()
    expect(row!.textContent).toContain('Not measured yet')
    expect(all(row!, (n) => n.nodeName === 'a')[0].attributes.href).toBe('#harness/growth')
  })

  test('AI check dot field shows with answers; without, the answer row says so and the column is the radar alone', () => {
    const judge = { ...makeReportFixture().judge, answers: { yes: 5, no: 2, unsure: 1 } }
    const withAnswers = renderOverview(makeReportFixture({ judge }))
    expect(cls(withAnswers, 'tm-dotfield')).toHaveLength(1)
    const none = renderOverview(makeReportFixture({ judge: { ...judge, answers: undefined } }))
    expect(cls(none, 'tm-dotfield')).toHaveLength(0)
    expect(cls(none, 'tm-answers-row').some((r) => r.textContent.includes('Can I trust the AI check?'))).toBe(true)
    expect(cls(none, 'tm-overview-radar')).toHaveLength(1)
  })
})

