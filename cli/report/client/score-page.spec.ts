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
const cls = (root: FakeNode, name: string): FakeNode[] =>
  all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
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
  g.location = { hash: '#score' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('ScorePage', () => {
  test('renders composite score, grade, usual delta, legend, radar, and passes OldTabScan at #score', () => {
    const root = renderAt('#score')
    const text = root.textContent
    expect(text).toContain('Harness score')
    expect(text).toContain('72')
    expect(text).toContain('out of 100 · grade B · last 30 days')
    expect(text).toContain('6 points above your usual 66')
    expect(text).toContain('What stands behind the score')
    expect(text).toContain('The score uses 5 of 6 axes.')
    expect(text).toContain('Autonomy needs permission and response-time signals.')
    expect(text).toContain('How the score is worked out')
    expect(cls(root, 'tm-radar-svg').length).toBe(1)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders Early estimate hover note at 19 tasks and hides it at 20 tasks (J-06, S-06)', () => {
    const base = makeReportFixture()
    const score19 = {
      ...base.score!,
      earlyEstimate: true,
      counts: { ...base.score!.counts, finishedTotal: 19, neededTotal: 20 },
    }
    const root19 = renderAt('#score', makeReportFixture({ score: score19 }))
    const wraps19 = cls(root19, 'tm-hover-wrap')
    const early19 = wraps19.find((w) => w.children[0]?.textContent === 'Early estimate')
    expect(early19).toBeDefined()
    const btn19 = early19!.children[0]
    const tip19 = early19!.children[1]
    expect(tip19.attributes.hidden).toBe('')
    btn19.dispatch('focus')
    expect(tip19.attributes.hidden).toBeUndefined()
    expect(tip19.textContent).toContain('A normal score needs 20 finished tasks across your projects. You have 19')
    btn19.dispatch('blur')
    expect(tip19.attributes.hidden).toBe('')

    const score20 = {
      ...base.score!,
      earlyEstimate: false,
      counts: { ...base.score!.counts, finishedTotal: 20, neededTotal: 20 },
    }
    const root20 = renderAt('#score', makeReportFixture({ score: score20 }))
    const early20 = cls(root20, 'tm-hover-wrap').find((w) => w.children[0]?.textContent === 'Early estimate')
    expect(early20).toBeUndefined()
  })

  test('renders Small sample hover note at 4 tasks and hides it at 5 tasks (S-06)', () => {
    const base = makeReportFixture()
    const score4 = {
      ...base.score!,
      smallSample: true,
      counts: { ...base.score!.counts, inScope: 4, neededScope: 5 },
    }
    const root4 = renderAt('#score', makeReportFixture({ score: score4 }))
    const small4 = cls(root4, 'tm-hover-wrap').find((w) => w.children[0]?.textContent === 'Small sample')
    expect(small4).toBeDefined()
    small4!.children[0].dispatch('mouseenter')
    expect(small4!.children[1].attributes.hidden).toBeUndefined()
    expect(small4!.children[1].textContent).toContain('This scope has fewer than 5 tasks (4).')
    small4!.children[0].dispatch('mouseleave')
    expect(small4!.children[1].attributes.hidden).toBe('')

    const score5 = {
      ...base.score!,
      smallSample: false,
      counts: { ...base.score!.counts, inScope: 5, neededScope: 5 },
    }
    const root5 = renderAt('#score', makeReportFixture({ score: score5 }))
    const small5 = cls(root5, 'tm-hover-wrap').find((w) => w.children[0]?.textContent === 'Small sample')
    expect(small5).toBeUndefined()
  })

  test('scoring mode dropdown recomputes immediately to scoresByMode.research and drops Quality (S-02)', () => {
    const root = renderAt('#score')
    const select = all(root, (n) => n.nodeName === 'select' && n.attributes['data-control'] === 'scoring-mode')[0]
    expect(select).toBeDefined()
    select.value = 'research'
    select.dispatch('change')
    const text = root.textContent
    expect(text).toContain('70')
    expect(text).toContain('Quality is not used for Research.')
    expect(text).toContain('not used')
  })

  test('switches inline between Against your history and Against public benchmarks (S-11)', () => {
    const root = renderAt('#score')
    expect(root.textContent).toContain('Against your history')
    const benchTab = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Against public benchmarks')[0]
    expect(benchTab).toBeDefined()
    benchTab.dispatch('click')
    expect(all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#score/benchmarks').length).toBeGreaterThan(0)
  })

  test('scope switch toggles between Session, Project, and Week scores', () => {
    const base = makeReportFixture()
    const sId = base.events[0].session_id
    const sessionScore = { ...base.score!, scope: { kind: 'session' as const, id: sId }, composite: 61, grade: 'C' as const }
    const weekScore = { ...base.score!, scope: { kind: 'week' as const, id: '2026-W51' }, composite: 79, grade: 'B' as const }
    const data = makeReportFixture({
      scoresByScope: {
        session: { [sId]: sessionScore },
        week: { '2026-W51': weekScore },
      },
    })
    const root = renderAt('#score', data)
    const sessionTab = all(root, (n) => n.attributes['data-scope'] === 'session')[0]
    sessionTab.dispatch('click')
    expect(root.textContent).toContain('61')
    expect(root.textContent).toContain('grade C')

    const weekTab = all(root, (n) => n.attributes['data-scope'] === 'week')[0]
    weekTab.dispatch('click')
    expect(root.textContent).toContain('79')
    expect(root.textContent).toContain('2026-W51')
  })

  test('clicking an axis updates detail panel and links to #problems/findings?axis=<axisId> (S-09)', () => {
    const root = renderAt('#score')
    const qualityBtn = all(root, (n) => n.attributes['data-axis-select'] === 'quality')[0]
    expect(qualityBtn).toBeDefined()
    qualityBtn.dispatch('click')
    const whyLink = all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#problems/findings?axis=quality')[0]
    expect(whyLink).toBeDefined()
    expect(root.textContent).toContain('Quality 83')
  })

  test('handles score: null gracefully and judgeId empty cleanly', () => {
    const rootNull = renderAt('#score', makeReportFixture({ score: null, scoresByMode: { build: null, fix: null, research: null, ops: null } }))
    expect(rootNull.textContent).toContain('—')
    expect(rootNull.textContent).toContain('Not enough data to compute a score yet.')

    const base = makeReportFixture()
    const noJudgeScore = { ...base.score!, judgeId: '' }
    const rootNoJudge = renderAt('#score', makeReportFixture({ score: noJudgeScore }))
    expect(rootNoJudge.textContent).toContain('the AI-judged parts are left out')
    expect(all(rootNoJudge, (n) => n.nodeName === 'a' && n.attributes.href === '#settings/judge').length).toBeGreaterThan(0)
  })

  test('renders hostile judge name, periodLabel, and session name as literal text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const sId = base.events[0].session_id
    const data = makeReportFixture({
      periodLabel: hostile,
      sessionNames: { ...base.sessionNames, [sId]: hostile },
      judge: { ...base.judge, activeLabel: hostile },
    })
    const root = renderAt('#score', data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })
})
