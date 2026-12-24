import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { makeReportFixture } from '../fixtures/report-fixture'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { ScorePage } from './score-page'
import { ScoreBenchmarksPage } from './score-benchmarks-page'
import { ScoreMethodPage } from './score-method-page'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

function makeRegistry(): DefaultPages {
  return DefaultPages.create()
    .register('score', 'score', ScorePage.render)
    .register('score', 'benchmarks', ScoreBenchmarksPage.render)
    .register('score', 'method', ScoreMethodPage.render)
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
  const docEl = new FakeNode('html')
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = docEl
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  g.location = { hash: '#score/benchmarks' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('ScoreBenchmarksPage', () => {
  test('renders all 4 benchmarks with metric, date, checked results, caveats, and passes OldTabScan', () => {
    const root = renderAt('#score/benchmarks')
    const text = root.textContent
    expect(text).toContain('How you compare with public benchmarks')
    expect(text).toContain('The model')
    expect(text).toContain('Your harness')
    expect(text).toContain('Both together')
    expect(text).toContain('SWE-bench Verified')
    expect(text).toContain('tau-bench')
    expect(text).toContain('Terminal-Bench 2.0')
    expect(text).toContain('METR time horizon')
    expect(text).toContain('resolved, percent')
    expect(text).toContain('2026-02-17')
    expect(text).toContain('Claude Haiku 4.5, high effort: 66.6%')
    expect(text).not.toContain('demo values')
    expect(text.split('No current result we could check').length - 1).toBe(2)
    expect(text).toContain('Read with care')
    expect(text).toContain('Nothing is fetched while you work.')
    expect(text).toContain('How the AI check is tested')
    expect(text).toContain('Copy the method for an LLM')
    expect(all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#score').length).toBeGreaterThan(0)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('each public test is one row: what its models share is said once, a range stands beside its model', () => {
    const root = renderAt('#score/benchmarks')
    const rows = all(root, (n) => n.nodeName === 'tr' && n.children.some((c) => c.nodeName === 'td'))
    expect(rows.length).toBe(4)
    const swe = rows.find((r) => r.textContent.includes('SWE-bench Verified'))!.textContent
    expect(swe.split('one try per task, 500 tasks').length - 1).toBe(1)
    expect(swe.split('2026-02-17').length - 1).toBe(1)
    for (const model of ['Claude Opus 4.6: 75.6%', 'Claude Sonnet 4.5, high effort: 71.4%', 'GPT 5.2, high effort: 72.8%']) expect(swe).toContain(model)
    const metr = rows.find((r) => r.textContent.includes('METR time horizon'))!.textContent
    expect(metr.split('Measured by METR').length - 1).toBe(1)
    expect(metr).toContain('Claude Opus 4.6: 719 minrange 317 to 3,634 min · 2026-02-05')
  })

  test('names the models that did the work, never the judge, and still marks made-up rows', () => {
    const base = makeReportFixture()
    const models = [...new Set(base.events.map((e) => e.actor.model).filter(Boolean))]
    const demo = { ...base.benchmarks!, points: base.benchmarks!.points.map((p, i) => (i === 0 ? { ...p, demo: true } : p)) }
    const root = renderAt('#score/benchmarks', makeReportFixture({ benchmarks: demo }))
    const model = all(root, (n) => n.nodeName === 'section' && n.textContent.startsWith('The model'))[0]!
    expect(model.textContent).toContain(models[0] ?? 'Model not recorded')
    expect(model.textContent).not.toContain('(your Claude)')
    expect(root.textContent).toContain('demo values')
  })

  test('renders clean missing-file notice when benchmarks is null while keeping summary and caveats', () => {
    const root = renderAt('#score/benchmarks', makeReportFixture({ benchmarks: null }))
    const text = root.textContent
    expect(text).toContain('Benchmark file is missing. Rebuild after restoring cli/benchmarks/benchmarks.json.')
    expect(text).toContain('The model')
    expect(text).toContain('Your harness')
    expect(text).toContain('Both together')
    expect(text).toContain('Read with care')
  })

  test('renders hostile benchmark subject and note as literal text and rejects javascript URLs', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const poisoned = {
      ...base.benchmarks!,
      points: base.benchmarks!.points.map((p, i) => i === 0 ? { ...p, subject: hostile, note: hostile, source_url: 'javascript:alert(1)' } : p),
    }
    const root = renderAt('#score/benchmarks', makeReportFixture({ benchmarks: poisoned }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(all(root, (n) => n.attributes.href === 'javascript:alert(1)').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })
})
