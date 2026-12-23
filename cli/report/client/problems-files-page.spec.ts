import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsFilesPage } from './problems-files-page'
import { ReportShell } from './report-shell'
import { ListMemory } from './ui/templates/list-memory'
import { FILES_STYLE } from './styles/files-style'
import { TouchesStrip } from './ui/touches-strip'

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
  ListMemory.clear()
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

const runs = (row: FakeNode): [FakeNode[], FakeNode[]] => {
  const [bad, good] = cls(row, 'tm-files-run')
  return [cls(bad!, 'tm-files-tick'), cls(good!, 'tm-files-tick')]
}
const styleVar = (root: FakeNode, name: string): number =>
  Number(new RegExp(`${name}:([\\d.]+)px`).exec(cls(root, 'tm-files-table')[0]!.attributes.style ?? '')?.[1])
/** a report whose one ranked file has these counts */
const oneFile = (touches: number, troubleEvents: number) => {
  const base = makeReportFixture()
  const file = { ...base.hotspots.all.files[0]!, path: 'src/a.ts', touches, troubleEvents, perTouch: troubleEvents / touches, tasks: 5, sessions: 5, lowConfidence: false, rank: 1 }
  return makeReportFixture({ hotspots: { all: { ...base.hotspots.all, totalFiles: 1, rankedFiles: 1, files: [file] }, d30: base.hotspots.d30 } })
}

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('problems', 'files', (host, ctx) => ProblemsFilesPage.render(host, ctx, ctx.route.id))
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('ProblemsFilesPage', () => {
  test('problem ticks are bad, touch ticks are good, in two runs', () => {
    const root = renderAt('#problems/files')
    const row = cls(root, 'tm-file-row')[0]!
    const [bad, good] = runs(row)
    // checkout.py: 38 problems, 66 touches, one tick each
    expect(bad.length).toBe(38)
    expect(good.length).toBe(66)
    expect(bad.every((t) => (t.attributes.class ?? '').split(' ').includes('bad'))).toBe(true)
    expect(good.every((t) => (t.attributes.class ?? '').split(' ').includes('good'))).toBe(true)
    expect(FILES_STYLE).toContain('.tm-files-tick.bad { background: var(--bad); }')
    expect(FILES_STYLE).toContain('.tm-files-tick.good { background: var(--good); }')
  })

  test('3 problems in 1 touch draws 3 red and 1 green tick', () => {
    const [bad, good] = runs(cls(renderAt('#problems/files', oneFile(5, 3)), 'tm-file-row')[0]!)
    expect([bad.length, good.length]).toEqual([3, 5])
    // a file ranks only from 5 touches, so the one-touch case is the strip itself
    const strip = new TouchesStrip([{ path: 'src/pay.tsx', troubleEvents: 3, touches: 1 }], ProblemsFilesPage.touchesPerTick)
    const one = strip.cell({ path: 'src/pay.tsx', troubleEvents: 3, touches: 1 }) as unknown as FakeNode
    strip.paint(new FakeNode('div') as unknown as HTMLElement, 1000)
    const [b, g2] = runs(one)
    expect([b.length, g2.length]).toEqual([3, 1])
  })

  test('strip fills its width for a small file', () => {
    // 1000px is 200 slots, the width assumed until the page can measure one
    const root = renderAt('#problems/files', oneFile(12, 0))
    const [bad, good] = runs(cls(root, 'tm-file-row')[0]!)
    expect([bad.length, good.length]).toEqual([0, 12])
    const tick = styleVar(root, '--tick-w')
    expect(tick).toBeGreaterThan(3)
    const used = styleVar(root, '--bad-col') + 30 + 12 * (tick + 2) - 2
    expect(Math.abs(used - 1000)).toBeLessThan(3)
  })

  test('touches strip caps ticks', () => {
    expect(ProblemsFilesPage.touchesPerTick(12, 200)).toBe(1)
    expect(ProblemsFilesPage.touchesPerTick(20_000, 200)).toBe(100)
    expect(ProblemsFilesPage.touchesPerTick(0, 200)).toBe(1)
    for (const problems of [0, 1, 7_000, 20_000]) {
      const root = renderAt('#problems/files', oneFile(20_000, problems))
      const [bad, good] = runs(cls(root, 'tm-file-row')[0]!)
      expect(bad.length + good.length).toBeLessThanOrEqual(200)
      if (problems > 0) expect(bad.length).toBeGreaterThan(0)
      expect(root.textContent).toContain('touches, one tick per ')
    }
  })

  test('no tick is ever cut: both runs, the gap and the room for the red legend fit the strip', () => {
    const cases: Array<[number, number, number]> = [
      [380, 5, 60], [380, 0, 20_000], [1600, 0, 20_000], [380, 20_000, 20_000], [1600, 7_000, 20_000],
      [380, 20_000, 5], [200, 15, 23], [532, 15, 23], [380, 1, 1],
    ]
    for (const [width, troubleEvents, touches] of cases) {
      const counts = { path: 'src/a.ts', troubleEvents, touches }
      const strip = new TouchesStrip([counts], ProblemsFilesPage.touchesPerTick)
      const cell = strip.cell(counts) as unknown as FakeNode
      const root = new FakeNode('div')
      strip.paint(root as unknown as HTMLElement, width)
      const value = (name: string): number => Number(new RegExp(`${name}:([\\d.]+)px`).exec(root.attributes.style!)![1])
      const [bad, good] = runs(cell)
      const run = (n: number): number => (n === 0 ? 0 : n * (value('--tick-w') + 2) - 2)
      const drawn = value('--bad-col') + 30 + run(good.length)
      expect({ width, troubleEvents, touches, fits: drawn <= width && run(bad.length) <= value('--bad-col') })
        .toEqual({ width, troubleEvents, touches, fits: true })
      expect(value('--tick-w')).toBeGreaterThanOrEqual(3)
      if (troubleEvents > 0) expect(bad.length).toBeGreaterThan(0)
    }
  })

  test('every per-touch number has its hover line, and the head and bar show theirs on hover, focus and tap', () => {
    const root = renderAt('#problems/files')
    expect(cls(root, 'tm-files-pt-num')[0]!.attributes.title).toBe('Problems on this file divided by its touches.')
    const lines = [
      'Repeated failing steps, redone work, failed tests, tool errors and your corrections.',
      'One logged step that names this file.',
      'Problems on this file divided by its touches.',
      'Problems per touch, over all ranked files.',
    ]
    const targets = cls(root, 'tm-files-hinted')
    expect(targets.map((t) => cls(t, 'tm-hint')[0]!.textContent)).toEqual(lines)
    for (const target of targets) {
      const tip = cls(target, 'tm-hint')[0]!
      expect(target.attributes.tabindex).toBe('0')
      expect(target.attributes['aria-describedby']).toBe(tip.attributes.id)
      for (const [on, off] of [['mouseenter', 'mouseleave'], ['focus', 'blur'], ['click', 'blur']] as const) {
        target.dispatch(on)
        expect(tip.attributes.hidden).toBeUndefined()
        target.dispatch(off)
        expect(tip.attributes.hidden).toBe('')
      }
    }
  })

  test('the window buttons write the address, so a redraw keeps the window that was picked', () => {
    const root = renderAt('#problems/files/src%2Fcart%2Fcheckout.py?window=30d')
    const press = (label: string): void => all(root, (n) => n.nodeName === 'button' && n.textContent === label)[0]!.dispatch('click')
    const hash = (): string => (g.location as { hash: string }).hash
    press('All history')
    expect(hash()).toBe('#problems/files/src%2Fcart%2Fcheckout.py')
    press('Last 30 days')
    expect(hash()).toBe('#problems/files/src%2Fcart%2Fcheckout.py?window=30d')
  })

  test('the unranked list stays expanded after another file is picked', () => {
    const base = makeReportFixture()
    const low = Array.from({ length: 8 }, (_, i) => ({ ...base.hotspots.all.files[0]!, path: `low/f${i}.ts`, tasks: 1, lowConfidence: true, rank: null }))
    const data = makeReportFixture({ hotspots: { all: { ...base.hotspots.all, files: [base.hotspots.all.files[0]!, ...low] }, d30: base.hotspots.d30 } })
    const root = renderAt('#problems/files', data)
    expect(cls(root, 'tm-files-low-row').length).toBe(5)
    all(root, (n) => n.nodeName === 'button' && n.textContent === 'and 3 more files ›')[0]!.dispatch('click')
    expect(cls(root, 'tm-files-low-row').length).toBe(8)
    expect(cls(renderAt('#problems/files/src%2Fcart%2Fcheckout.py', data), 'tm-files-low-row').length).toBe(8)
  })

  test('the strip is described in whole words, singular for one', () => {
    const counts = { path: 'src/a.ts', troubleEvents: 1, touches: 1 }
    const cell = new TouchesStrip([counts], ProblemsFilesPage.touchesPerTick).cell(counts) as unknown as FakeNode
    expect(cell.attributes['aria-label']).toBe('1 problem, 1 touch')
  })

  test('a narrow screen puts the strip on its own line, and What went wrong is a row-size heading', () => {
    expect(FILES_STYLE).toMatch(/@media \(max-width: 700px\)[\s\S]*\.tm-file-row \.tm-files-strip \{ grid-column: 1 \/ -1/)
    expect(FILES_STYLE).toContain('.tm-files-wrong > h4 { margin: 0; font-size: var(--fs-row); font-weight: 700; }')
  })

  test('the strip is measured again 150 ms after a resize', async () => {
    let width = 1000
    let resize = (): void => {}
    g.window = { onkeydown: null, onhashchange: null, addEventListener: (_: string, fn: () => void) => { resize = fn }, removeEventListener: () => {} }
    Object.defineProperty(FakeNode.prototype, 'clientWidth', { configurable: true, get: () => width })
    try {
      const root = renderAt('#problems/files', oneFile(12, 0))
      const wide = styleVar(root, '--tick-w')
      width = 600
      resize()
      expect(styleVar(root, '--tick-w')).toBe(wide)
      await Bun.sleep(220)
      expect(styleVar(root, '--tick-w')).toBeLessThan(wide)
    } finally {
      delete (FakeNode.prototype as unknown as Record<string, unknown>).clientWidth
    }
  })

  test('the detail marks the project average on the bar, and no row draws its own line', () => {
    const root = renderAt('#problems/files')
    expect(cls(root, 'tm-files-avg-line').length).toBe(0)
    // 38 problems over 66 touches
    expect(cls(root, 'tm-files-meter-avg')[0]!.attributes.style).toBe('left:57.6%')
    expect(renderAt('#problems/files?more=problem').textContent).toContain('Project average: 0.58 problems per touch.')
  })

  test('headline says problems in touches, never of its touches', () => {
    const root = renderAt('#problems/files')
    const headline = all(root, (n) => n.nodeName === 'h2')[0]!.textContent
    expect(headline).toBe('src/cart/checkout.py: 38 problems in 66 touches, 0.58 problems per touch, close to the project average of 0.58.')
    expect(root.textContent).not.toMatch(/of its|\d+ of \d+/)
    expect(root.textContent).toContain('Problems per touch')
    expect(root.textContent).not.toMatch(/trouble in/i)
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
    const root = renderAt('#problems/files?more=problem', data)
    expect(root.textContent).toContain('Corrections that name a file are not counted on this page yet. The Tasks page lists every correction with its prompt.')
    expect(root.textContent).toContain('This page counts the files named in tool calls. It does not read your code.')
  })

  test('trouble is defined by what is counted: no correction in it when corrections are not counted', () => {
    const base = makeReportFixture()
    const missing = renderAt('#problems/files?more=problem', makeReportFixture({ hotspots: { all: { ...base.hotspots.all, signalsMissing: ['corrections'] }, d30: base.hotspots.d30 } }))
    expect(missing.textContent).not.toContain('or a correction on it')
    const counted = renderAt('#problems/files?more=problem', makeReportFixture({ hotspots: { all: { ...base.hotspots.all, signalsMissing: [] }, d30: base.hotspots.d30 } }))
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
  test('a touch and a problem are defined in the side panel', () => {
    const root = renderAt('#problems/files?more=problem')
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
    expect(root.textContent).toContain('not measuredtokens on this file')
  })
})

describe('ProblemsFilesPage: ties and the link to Causes', () => {
  test('two files with the same trouble per touch are named together in the headline', () => {
    const base = makeReportFixture()
    const [a, b, ...rest] = base.hotspots.all.files.filter((f) => !f.lowConfidence)
    const tied = [{ ...a!, path: 'src/a.ts', troubleEvents: 4, touches: 20, perTouch: 0.2 }, { ...b!, path: 'src/b.ts', troubleEvents: 3, touches: 15, perTouch: 0.2 }, ...rest.map((f) => ({ ...f, perTouch: Math.min(f.perTouch, 0.1) }))]
    const data = makeReportFixture({ hotspots: { all: { ...base.hotspots.all, files: tied }, d30: base.hotspots.d30 } })
    const h2 = all(renderAt('#problems/files', data), (n) => n.nodeName === 'h2')[0]!.textContent
    expect(h2).toContain('src/a.ts and src/b.ts tie at 0.20 problems per touch (4 in 20 and 3 in 15 touches)')
  })
  test('a file\'s problem kinds are not called Causes patterns', () => {
    const text = renderAt('#problems/files').textContent
    expect(text).not.toContain('Patterns in this file')
    expect(text).not.toContain('Open the patterns in Causes')
    expect(text).toContain('What went wrong')
    expect(text).toContain('What causes it ›')
  })
})
