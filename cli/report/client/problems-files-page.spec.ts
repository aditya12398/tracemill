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
  test('a ranked file shows its barcode: trouble touches as bad ticks, the rest clean', () => {
    const root = renderAt('#problems/files')
    const barcode = cls(root, 'tm-files-barcode')[0]!
    const ticks = cls(barcode, 'tm-files-tick')
    // checkout.py: 66 touches, 38 trouble events, one tick per touch
    expect(ticks.length).toBe(66)
    expect(cls(barcode, 'bad').length).toBe(38)
    expect(cls(barcode, 'clean').length).toBe(28)
  })

  test('fewer than 10 ranked files: no average line, the average is written out', () => {
    const root = renderAt('#problems/files')
    expect(cls(root, 'tm-files-avg-line').length).toBe(0)
    // 38 trouble events over 66 touches
    expect(root.textContent).toContain('Project average: 0.58 trouble per touch.')
  })

  test('10 or more ranked files: the average is drawn as a line in each row', () => {
    const base = makeReportFixture()
    const many = Array.from({ length: 10 }, (_, i) => ({ ...base.hotspots.all.files[0], path: `src/f${i}.py`, rank: i + 1 }))
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, rankedFiles: 10, files: many },
        d30: base.hotspots.d30,
      },
    })
    const root = renderAt('#problems/files', data)
    expect(cls(root, 'tm-files-avg-line').length).toBe(10)
    expect(root.textContent).not.toContain('Project average: 0.58 trouble per touch.')
  })

  test('the headline names the top file', () => {
    const root = renderAt('#problems/files')
    // plain counts first: trouble in N of its touches, then the rate
    expect(root.textContent).toMatch(/src\/cart\/checkout\.py had trouble in \d+ of its \d+ touches \(0\.58 per touch\)/)
    expect(root.textContent).toContain('the project average of 0.58.')
  })

  test('no ranked file: the empty state says so and the plain list follows', () => {
    const base = makeReportFixture()
    const unranked = base.hotspots.all.files.map((f) => ({ ...f, lowConfidence: true, rank: null }))
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, rankedFiles: 0, files: unranked },
        d30: { ...base.hotspots.d30, rankedFiles: 0, files: unranked },
      },
    })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('No file is ranked yet.')
    expect(root.textContent).toContain('The 2 files you touched are listed below with their counts.')
    expect(cls(root, 'tm-files-low-row').length).toBe(2)
  })

  test('files with tasks < 3 or touches < 5 are shown, not ranked', () => {
    const base = makeReportFixture()
    const mislabeled = {
      ...base.hotspots.all.files[0],
      path: 'src/pricing/coupons.py',
      sessions: 2,
      tasks: 2,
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
      tasks: 4,
      touches: 4,
      troubleEvents: 3,
      perTouch: 0.75,
      lowConfidence: false,
      rank: 2,
    }
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, totalFiles: 2, rankedFiles: 0, files: [mislabeled, lowTouches] },
        d30: { ...base.hotspots.d30, totalFiles: 2, rankedFiles: 0, files: [mislabeled, lowTouches] },
      },
    })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('No file is ranked yet.')
    expect(root.textContent).toContain('src/pricing/coupons.py')
    expect(root.textContent).toContain('46 touches, 2 tasks')
    expect(root.textContent).toContain('4 touches, 4 tasks')
    expect(cls(root, 'tm-files-low-row').length).toBe(2)
    expect(cls(root, 'tm-file-row').length).toBe(0)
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

  test('footnote lists signalsMissing', () => {
    const base = makeReportFixture()
    const data = makeReportFixture({
      hotspots: {
        all: { ...base.hotspots.all, signalsMissing: ['corrections'] },
        d30: base.hotspots.d30,
      },
    })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('Corrections that name a file are not counted on this page yet. The Tasks page lists every correction with its prompt.')
    expect(root.textContent).toContain('This page counts the files named in tool calls. It does not read your code.')
  })

  test('trouble is defined by what is counted: no correction in it when corrections are not counted', () => {
    const base = makeReportFixture()
    const missing = renderAt('#problems/files', makeReportFixture({ hotspots: { all: { ...base.hotspots.all, signalsMissing: ['corrections'] }, d30: base.hotspots.d30 } }))
    expect(missing.textContent).not.toContain('or a correction on it')
    const counted = renderAt('#problems/files', makeReportFixture({ hotspots: { all: { ...base.hotspots.all, signalsMissing: [] }, d30: base.hotspots.d30 } }))
    expect(counted.textContent).toContain('or a correction on it')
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

  test('a pattern opens the exact steps behind it, and See these steps filters Tasks to the file (restored)', () => {
    const root = renderAt('#problems/files/src%2Fcart%2Fcheckout.py')
    const tags = all(root, (n) => n.nodeName === 'button' && (n.attributes.class ?? '').includes('tm-files-tag'))
    expect(tags.length).toBeGreaterThan(0)
    expect(tags[0].attributes['aria-expanded']).toBe('false')
    tags[0].dispatch('click')
    expect(tags[0].attributes['aria-expanded']).toBe('true')
    const steps = all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').startsWith('#work/event/'))
    const note = all(root, (n) => (n.attributes.class ?? '').includes('tm-files-evidence'))[0]
    expect(steps.length > 0 || note.textContent.includes('No step references')).toBe(true)
    const tasks = all(root, (n) => n.nodeName === 'a' && n.textContent === 'See these steps in Tasks ›')[0]
    expect(tasks.attributes.href).toBe('#work/tasks?file=src%2Fcart%2Fcheckout.py')
  })
})

describe('ProblemsFilesPage plain words', () => {
  test('a touch and trouble are defined under the headline', () => {
    const root = renderAt('#problems/files')
    expect(root.textContent).toContain('A touch is one tool call that names the file.')
  })

  test('one touch is singular, and zero tokens on a file reads as not counted, never 0 tokens', () => {
    const base = makeReportFixture()
    const files = base.hotspots.all.files.map((f, i) => (i === 0 ? { ...f, tokens: 0 } : f))
    const low = { ...base.hotspots.all.files[0], path: 'README.md', touches: 1, tasks: 1, troubleEvents: 0, perTouch: 0, lowConfidence: true }
    const data = makeReportFixture({ hotspots: { all: { ...base.hotspots.all, files: [...files, low] }, d30: base.hotspots.d30 } })
    const root = renderAt('#problems/files', data)
    expect(root.textContent).toContain('1 touch, 1 task')
    expect(root.textContent).not.toContain('1 touches')
    expect(root.textContent).not.toContain(', 0 tokens')
    expect(root.textContent).toContain('Tokens are not counted per file.')
  })
})

describe('ProblemsFilesPage: ties and the link to Causes', () => {
  test('two files with the same trouble per touch are named together in the headline', () => {
    const base = makeReportFixture()
    const [a, b, ...rest] = base.hotspots.all.files.filter((f) => !f.lowConfidence)
    const tied = [{ ...a!, path: 'src/a.ts', troubleEvents: 4, touches: 20, perTouch: 0.2 }, { ...b!, path: 'src/b.ts', troubleEvents: 3, touches: 15, perTouch: 0.2 }, ...rest.map((f) => ({ ...f, perTouch: Math.min(f.perTouch, 0.1) }))]
    const data = makeReportFixture({ hotspots: { all: { ...base.hotspots.all, files: tied }, d30: base.hotspots.d30 } })
    const h2 = all(renderAt('#problems/files', data), (n) => n.nodeName === 'h2')[0]!.textContent
    expect(h2).toContain('src/a.ts and src/b.ts tie at 0.20 trouble per touch (4 of 20 and 3 of 15 touches)')
  })
  test('a file\'s trouble kinds are not called Causes patterns, and the link says what Causes holds', () => {
    const text = renderAt('#problems/files').textContent
    expect(text).not.toContain('Patterns in this file')
    expect(text).not.toContain('Open the patterns in Causes')
    expect(text).toContain('Trouble on this file')
    expect(text).toContain('Causes ranks the patterns behind trouble across the project ›')
  })
})
