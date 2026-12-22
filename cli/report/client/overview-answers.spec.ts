import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { DefaultPages } from './default-pages'
import { HarnessSample } from './harness/harness-sample'
import { OverviewAnswers } from './overview-answers'
import { OverviewPage } from './overview-page'
import type { PageContext } from './page-registry'
import { ReportShell } from './report-shell'
import type { ReportData } from '../report-data'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] =>
  all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))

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

function ctxFor(data: ReportData): PageContext {
  return {
    data,
    events: data.events,
    route: { tab: 'overview', section: 'main' },
    state: {} as PageContext['state'],
    navigate: () => {},
    rerender: () => {},
  }
}

describe('OverviewAnswers', () => {
  test('line 1 reads the composite, grade and distance from usual, with the weakest area', () => {
    const [line] = OverviewAnswers.lines(ctxFor(makeReportFixture()))
    expect(line.question).toBe('How am I doing?')
    expect(line.answer).toContain('72, a B')
    expect(line.answer).toContain('6 above')
    expect(line.answer).toContain('Focus is the weakest area at 54.')
  })

  test('line 2 is null with "No patterns found yet." when there are no failure modes', () => {
    const lines = OverviewAnswers.lines(ctxFor(makeReportFixture({ failureModes: [] })))
    expect(lines[1].answer).toBeNull()
    expect(lines[1].missing).toBe('No patterns found yet.')
  })

  test('line 2 counts the patterns that cover 80% of lost minutes, leaving out cost', () => {
    const base = makeReportFixture()
    const mode = (id: string, name: string, lostMs: number) => ({ ...base.failureModes[0], id, name, lostMs })
    const failureModes = [
      mode('loop', 'Going in circles (loops)', 360_000),
      mode('rework', 'Redone work (rework)', 120_000),
      mode('tool_error', 'Tool error', 60_000),
      mode('cost', 'Spent a lot for little', 900_000),
    ]
    const [, line2] = OverviewAnswers.lines(ctxFor(makeReportFixture({ failureModes })))
    expect(line2.answer).toBe('2 patterns make up 8 of the 9 minutes lost; going in circles leads.')
  })

  test('line 3 names the top ranked file and its trouble per touch against the project average', () => {
    const [, , line3] = OverviewAnswers.lines(ctxFor(makeReportFixture()))
    expect(line3.answer).toBe('src/cart/checkout.py has 1.0× the usual trouble per touch.')
    expect(line3.href).toBe('#problems/files')
  })

  test('line 4 is always null with its missing text', () => {
    const line4 = OverviewAnswers.lines(ctxFor(makeReportFixture()))[3]
    expect(line4.question).toBe('Did my last change help?')
    expect(line4.answer).toBeNull()
    expect(line4.missing).toBe('Pick two sides on Before and after to compare them.')
  })

  test('line 5 gives thinking and waiting shares of the time in the events', () => {
    const line5 = OverviewAnswers.lines(ctxFor(makeReportFixture()))[4]
    expect(line5.answer).toMatch(/^Thinking \d+%, waiting for you \d+%\.$/)
  })

  test('line 5 is null with "No sessions in this range." when there are no events', () => {
    const line5 = OverviewAnswers.lines(ctxFor(makeReportFixture({ events: [] })))[4]
    expect(line5.answer).toBeNull()
    expect(line5.missing).toBe('No sessions in this range.')
  })

  test('line 6 counts the AI check answers and agreement with the active judge', () => {
    const base = makeReportFixture()
    const judge = { ...base.judge, answers: { yes: 12, no: 3, unsure: 1 } }
    const line6 = OverviewAnswers.lines(ctxFor(makeReportFixture({ judge })))[5]
    expect(line6.answer).toBe('On; 12 yes, 3 no, 1 unsure so far. Agrees with your marks on 29 of 30 steps.')
  })

  test('line 6 says the AI check is off when the judge is off', () => {
    const base = makeReportFixture()
    const judge = { ...base.judge, activeLabel: 'Off' }
    const line6 = OverviewAnswers.lines(ctxFor(makeReportFixture({ judge })))[5]
    expect(line6.answer).toBe('The AI check is off.')
  })

  test('seven lines link to the answering pages in order', () => {
    const lines = OverviewAnswers.lines(ctxFor(makeReportFixture()))
    expect(lines).toHaveLength(7)
    expect(lines.map((l) => l.href)).toEqual([
      '#score',
      '#problems/causes',
      '#problems/files',
      '#compare/runs',
      '#compare/cost',
      '#settings/judge',
      '#harness/growth',
    ])
  })

  test('render puts one row per line in the .tm-answers block with the title and the links', () => {
    const root = OverviewAnswers.render(ctxFor(makeReportFixture())) as unknown as FakeNode
    expect(cls(root, 'tm-answers')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'h3' && n.textContent === 'Answers from each page')).toHaveLength(1)
    const links = all(root, (n) => n.nodeName === 'a')
    expect(links.map((a) => a.attributes.href)).toEqual([
      '#score',
      '#problems/causes',
      '#problems/files',
      '#compare/runs',
      '#compare/cost',
      '#settings/judge',
      '#harness/growth',
    ])
  })

  test('the one-screen overview page no longer includes the answers block', () => {
    const pages = DefaultPages.create().register('overview', 'main', OverviewPage.render)
    const root = (g.document as FakeDocument).createElement('div')
    ReportShell.render(root as unknown as HTMLElement, makeReportFixture(), pages)
    // the answer rows left the one-screen Overview (the top three problems and the tabs answer instead)
    expect(cls(root as unknown as FakeNode, 'tm-answers')).toHaveLength(0)
  })

  test('harness line: real data gives the latest round against the baseline; sample data never shows here', () => {
    const real = { ...HarnessSample.data(), source: 'recorded' as const }
    const withReal = OverviewAnswers.lines(ctxFor(makeReportFixture({ harness: real } as Partial<ReportData>)))
    expect(withReal[withReal.length - 1].answer).toBe('Round 9: 61% of unseen tasks finished, against 18% for the bare agent.')
    const withSample = OverviewAnswers.lines(ctxFor(makeReportFixture({ harness: HarnessSample.data() } as Partial<ReportData>)))
    expect(withSample[withSample.length - 1].answer).toBe(null)
  })

  test('the causes line carries ranked bars: the leader red, at full length, the rest shorter', () => {
    const line = OverviewAnswers.lines(ctxFor(makeReportFixture()))[1]
    expect(line.bars && line.bars.length).toBeGreaterThan(0)
    expect(line.bars![0].lead).toBe(true)
    expect(line.bars![0].share).toBe(1)
    for (const b of line.bars!.slice(1)) { expect(b.lead).toBe(false); expect(b.share).toBeLessThanOrEqual(1) }
  })
})
