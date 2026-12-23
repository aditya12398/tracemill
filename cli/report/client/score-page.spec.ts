import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import type { AxisId } from '../../score/axis-id'
import type { AxisScore } from '../../score/score-result'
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
  g.document = new FakeDocument([])
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) }
  g.window = {}
})
afterEach(() => { [g.document, g.location, g.localStorage, g.window] = saved })

const axis = (id: AxisId, score: number | null, weight: number, dropped: AxisScore['dropped'] = null): AxisScore =>
  ({ ...makeReportFixture().score!.axes[0]!, axis: id, score, weight, dropped, missingReason: undefined, floorApplied: false })

const lossy = (over: Partial<ReportData> = {}): ReportData => {
  const base = makeReportFixture()
  return makeReportFixture({
    score: { ...base.score!, composite: 89.7, grade: 'A', axes: [
      axis('success', 96.9, 23.529411764705884), axis('reliability', 75.8, 11.764705882352942), axis('focus', 62.1, 17.647058823529413),
      axis('efficiency', 73, 0), axis('autonomy', 100, 11.764705882352942), axis('quality', 100, 35.294117647058826),
    ] },
    ...over,
  })
}

const page = (root: FakeNode): FakeNode => cls(root, 'tm-page-host')[0]!

describe('ScorePage: from 100 down', () => {
  test('the headline names the biggest drop with both numbers', () => {
    const root = renderAt('#score', lossy())
    expect(cls(root, 'tm-answer-q')[0]!.textContent).toBe('What stands between me and 100?')
    expect(cls(root, 'tm-answer-h')[0]!.textContent).toBe('Focus takes 6.7 of the 10.3 points you lose.')
  })

  test('one row per drop, biggest first, each with a bar that says what it takes off', () => {
    const root = renderAt('#score', lossy())
    const rows = cls(root, 'tm-wf-drop')
    expect(rows.map((r) => cls(r, 'tm-wf-name')[0]!.textContent)).toEqual(['Focus', 'Reliability', 'Success'])
    expect(rows.map((r) => cls(r, 'tm-wf-points')[0]!.textContent)).toEqual(['−6.7', '−2.8', '−0.7'])
    const bar = cls(rows[0]!, 'tm-wf-bar')[0]!
    expect(bar.attributes.title).toBe('Focus scored 62 of 100 and is 18% of the score, so it takes off 6.7 points.')
    expect(bar.attributes['aria-label']).toBe(bar.attributes.title)
    expect(cls(rows[0]!, 'tm-wf-points')[0]!.attributes.title).toBe('What this part takes off the score: its weight times its gap to 100.')
  })

  test('the parts that take nothing off, and the one not counted, are said in one line', () => {
    const text = page(renderAt('#score', lossy())).textContent
    expect(text).toContain('Autonomy, Quality')
    expect(text).toContain('take nothing off.')
    expect(text).toContain('Efficiency is not counted.')
  })

  test('a part with no data is an outline labelled not measured and left out of the sum', () => {
    const data = lossy()
    data.score!.axes = data.score!.axes.map((a) => a.axis === 'success' ? axis('success', null, 0, 'no-data') : a)
    const root = renderAt('#score', data)
    const row = cls(root, 'tm-wf-missing')[0]!
    expect(row.textContent).toContain('Success')
    expect(row.textContent).toContain('not measured')
    expect(cls(row, 'tm-wf-outline').length).toBe(1)
    expect(cls(row, 'tm-wf-bar').length).toBe(0)
    expect(cls(row, 'tm-wf-points').length).toBe(0)
  })

  test('behind a drop: its causes from the report data, and how many repeat with a fix to try', () => {
    const data = lossy()
    const ids = data.events.filter((e) => e.event_type === 'tool_call').slice(0, 3).map((e) => e.id)
    data.failureModes = [{ ...data.failureModes[0]!, id: 'rework', name: 'Redone work (rework)', sessions: 3, stepIds: ids, fixOptions: [{ ...data.failureModes[0]!.fixOptions[0]!, planned: false }] }]
    const row = cls(renderAt('#score', data), 'tm-wf-drop')[0]!
    expect(row.textContent).toContain('3 steps redone or failing again, in ')
    expect(row.textContent).toContain('Redone work 3')
    expect(row.textContent).toContain('3 of 3 steps in a mistake that repeats')
  })

  test('the score bar, your usual and no letter grade', () => {
    const root = renderAt('#score', lossy())
    const end = cls(root, 'tm-wf-score')[0]!
    expect(end.textContent).toContain('90')
    expect(end.textContent).toContain('your usual is 66')
    expect(page(root).textContent).not.toMatch(/\ban? [A-E]\b|[Gg]rade/)
    expect(cls(root, 'tm-score-grade').length).toBe(0)
  })

  test('weekly scores are the scorer\'s per week, as whole numbers', () => {
    const base = makeReportFixture()
    const week = Object.fromEntries([['2026-11-30', 82.7], ['2026-12-07', 89.8], ['2026-12-14', 85.7]].map(([k, v]) => [k, { ...base.score!, composite: v as number }]))
    const root = renderAt('#score', lossy({ scoresByScope: { session: {}, week } }))
    expect(cls(root, 'tm-wk-value').map((n) => n.textContent)).toEqual(['83', '90', '86'])
    expect(cls(root, 'tm-wk-date').map((n) => n.textContent)).toEqual(['30 Nov', '7 Dec', '14 Dec'])
  })

  const ruled = (sides: boolean): ReportData => {
    const data = lossy()
    const times = data.events.map((e) => e.ts).sort((a, b) => a - b)
    const ts = times[Math.floor(times.length / 2)]!
    const week = Object.fromEntries(['2026-11-30', '2026-12-07', '2026-12-14'].map((k) => [k, data.score!]))
    return { ...data,
      scoresByScope: { session: {}, week },
      applied: [{ id: 'r1', text: 'Read a file before changing it.', target: 'CLAUDE.md', kinds: ['rework'], ts }],
      scoreExtras: { unsuccessful: [], rules: [{ id: 'r1', before: { score: 88.4, tasks: 76 }, after: sides ? { score: 89.9, tasks: 34 } : null }] },
    }
  }

  test('one line gives the score before and after a rule, and says that shows no cause', () => {
    const text = page(renderAt('#score', ruled(true))).textContent
    expect(text).toContain('“Read a file before changing it.”')
    expect(text).toContain('Score 88.4 before the rule, 89.9 after.')
    expect(text).toContain('That does not show the rule caused it.')
    expect(text).toContain('rule added')
  })

  test('with a score on one side only, there is no before and after line', () => {
    const text = page(renderAt('#score', ruled(false))).textContent
    expect(text).not.toContain('before the rule, ')
    expect(text).not.toContain('That does not show')
  })

  test('the method opens in the side panel', () => {
    const closed = renderAt('#score', lossy())
    expect(cls(closed, 'tm-side-panel').length).toBe(0)
    const link = all(closed, (n) => n.attributes['data-more'] === 'method')[0]!
    expect(link.textContent).toBe('How this is worked out ›')
    const open = renderAt('#score?more=method', lossy())
    const panel = cls(open, 'tm-side-panel')[0]!
    expect(panel.textContent).toContain('What each area is measured from')
    expect(panel.textContent).toContain('What counts most depends on the kind of work')
  })

  test('the side panel holds which score is shown, and the page says when it is not the usual one', () => {
    const base = makeReportFixture()
    const sId = base.events[0]!.session_id
    const data = lossy({ sessionNames: { [sId]: 'First session' }, scoresByScope: { session: { [sId]: { ...base.score!, composite: 61 } }, week: {} } })
    const root = renderAt('#score?more=method', data)
    all(root, (n) => n.attributes['data-scope'] === 'session')[0]!.dispatch('click')
    expect(page(root).textContent).toContain('Showing one session: First session.')
    expect(cls(root, 'tm-wf-score')[0]!.textContent).toContain('61')
    const mode = all(root, (n) => n.attributes['data-control'] === 'scoring-mode')[0]!
    mode.value = 'research'
    mode.dispatch('change')
    expect(page(root).textContent).toContain('scored as Research')
  })

  test('an early estimate and a small sample are said under the answer', () => {
    const base = makeReportFixture()
    const data = lossy()
    data.score = { ...data.score!, earlyEstimate: true, smallSample: true, counts: { ...base.score!.counts, finishedTotal: 19, neededTotal: 20 } }
    const root = renderAt('#score', data)
    expect(page(root).textContent).toContain('Early estimate')
    expect(page(root).textContent).toContain('small sample')
    expect(all(root, (n) => n.attributes.role === 'tooltip')[0]!.textContent).toContain('You have 19.')
  })

  test('no score shows the empty state', () => {
    const root = renderAt('#score', makeReportFixture({ score: null, scoresByMode: { build: null, fix: null, research: null, ops: null } }))
    expect(root.textContent).toContain('Not scored yet.')
    expect(cls(root, 'tm-wf-drop').length).toBe(0)
  })

  test('hostile names stay literal text, and no old tab is named', () => {
    const hostile = '<script>alert(1)</script>'
    const data = lossy()
    data.applied = [{ id: 'r1', text: hostile, target: 'x', kinds: [], ts: data.events[0]!.ts }]
    const root = renderAt('#score', data)
    expect(all(root, (n) => n.nodeName === 'script').length).toBe(0)
    expect(root.textContent).toContain(hostile)
    expect(OldTabScan.find(serialize(renderAt('#score', lossy())))).toEqual([])
  })
})

