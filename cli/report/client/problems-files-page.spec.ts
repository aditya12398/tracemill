import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsFilesPage } from './problems-files-page'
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
  g.location = { hash: '#problems/files' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('problems', 'files', (host, ctx) => ProblemsFilesPage.render(host, ctx, ctx.route.id))
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('ProblemsFilesPage', () => {
  test('renders KPIs, file table, legend, and selected breakdown with Why? evidence links', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/files/src%2Fcart%2Fcheckout.py', data)
    const text = root.textContent

    expect(text).toContain('Most trouble per touch came from')
    expect(text).toContain('src/cart/checkout.py')
    expect(text).toContain('trouble events, top file')
    expect(text).toContain('touches of the top file')
    expect(text).toContain('trouble per touch, top file')
    expect(text).toContain('files rated reliable')
    expect(text).toContain('Low confidence: fewer than 3 sessions or 5 touches. Shown, not ranked.')
    expect(text).toContain('Where the score comes from')
    expect(text).toContain('Loops')
    expect(text).toContain('Reworked edits')
    expect(text).toContain('Failed tests')
    expect(text).toContain('Tool errors')
    expect(text).toContain('Your corrections naming it')
    expect(text).toContain('Reverts')
    expect(text).toContain('Test outcome')
    expect(text).toContain('fail')
    expect(text).toContain('Edit churn')
    expect(text).toContain('12 beyond first')
    expect(text).toContain('Files counts files named in tool events.')

    const whyBtns = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Why?')
    expect(whyBtns.length).toBeGreaterThanOrEqual(6)
    whyBtns[0].dispatch('click')
    expect(all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/event/')).length).toBeGreaterThanOrEqual(1)
  })

  test('forces file with sessions < 3 or touches < 5 to Low confidence and unranked', () => {
    const base = makeReportFixture()
    const mislabeled = {
      ...base.hotspots.all.files[0],
      path: 'src/pricing/coupons.py',
      sessions: 2,
      touches: 46,
      troubleEvents: 19,
      perTouch: 19 / 46,
      lowConfidence: false,
      rank: 1,
    }
    const lowTouches = {
      ...base.hotspots.all.files[0],
      path: 'src/tiny.py',
      sessions: 4,
      touches: 4,
      troubleEvents: 3,
      perTouch: 0.75,
      lowConfidence: false,
      rank: 2,
    }
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, totalFiles: 2, rankedFiles: 2, files: [mislabeled, lowTouches] },
        d30: { ...base.hotspots.d30, totalFiles: 2, rankedFiles: 2, files: [mislabeled, lowTouches] },
      },
    })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('No file has enough history to rank yet.')
    expect(root.textContent).toContain('0 of 2')
    const rows = cls(root, 'tm-file-row')
    expect(rows.length).toBe(2)
    for (const row of rows) {
      expect(row.textContent).toContain('Low confidence')
      expect(row.attributes['data-rank']).toBe('')
    }
  })

  test('switches between All history and Last 30 days windows', () => {
    const base = makeReportFixture()
    const d30File = { ...base.hotspots.all.files[0], path: 'src/recent-only.py' }
    const data = makeReportFixture({
      hotspots: {
        all: base.hotspots.all,
        d30: { ...base.hotspots.d30, totalFiles: 1, rankedFiles: 1, files: [d30File] },
      },
    })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('src/cart/checkout.py')
    const d30Btn = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Last 30 days')[0]
    expect(d30Btn).toBeDefined()
    d30Btn.dispatch('click')
    expect(root.textContent).toContain('src/recent-only.py')
  })

  test('shows missing signals notice when signalsMissing is populated', () => {
    const base = makeReportFixture()
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, signalsMissing: ['corrections'] },
        d30: base.hotspots.d30,
      },
    })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('Not enough signal data for: corrections.')
  })

  test('escapes hostile HTML in file path', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, files: [{ ...base.hotspots.all.files[0], path: hostile }] },
        d30: base.hotspots.d30,
      },
    })
    const root = renderAt('#problems/files', data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('passes OldTabScan with zero hits', () => {
    const root = renderAt('#problems/files')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })
})
