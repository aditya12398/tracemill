import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { SCORE_V093_WORDS } from './words/score-v093-words'
import { OVERVIEW_V1_WORDS } from './words/overview-v1-words'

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
  test('the headline names what holds the score back by the same rule as the chart: an area with no weight never does, and it says so', () => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((a) => a.axis === 'efficiency' ? { ...a, score: 40, weight: 0 } : a.axis === 'focus' ? { ...a, score: 80 } : a.axis === 'reliability' ? { ...a, score: 75 } : a)
    const root = renderAt('#score', makeReportFixture({ score: { ...base.score!, axes, composite: 88, grade: 'A' } }))
    const text = root.textContent
    expect(text).toContain('88, an A')
    expect(text).not.toContain('is holding you back')
    expect(text).toContain('Every area that counts in the score is 70 or above.')
    const eff = cls(root, 'tm-meter-row').find((n) => n.textContent.startsWith('Efficiency'))
    expect(eff?.textContent).toContain('not counted in the score yet')
  })

  test('renders six meter rows, a missing axis, and passes OldTabScan at #score', () => {
    const root = renderAt('#score')
    expect(cls(root, 'tm-meter-row').length).toBe(6)
    expect(root.textContent).toContain('Not measured yet')
    expect(root.textContent).toContain('no data yet')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('shows the bands at 31 finished tasks and hides them at 4', () => {
    const base = makeReportFixture()
    const many = renderAt('#score', makeReportFixture({ score: { ...base.score!, counts: { ...base.score!.counts, finishedTotal: 31 } } }))
    expect(cls(many, 'banded').length).toBeGreaterThan(0)

    const few = renderAt('#score', makeReportFixture({ score: { ...base.score!, counts: { ...base.score!.counts, finishedTotal: 4 } } }))
    expect(cls(few, 'banded').length).toBe(0)
  })

  test('hides the bands on a small sample even with 10 or more finished tasks', () => {
    const base = makeReportFixture()
    const root = renderAt('#score', makeReportFixture({ score: { ...base.score!, smallSample: true, counts: { ...base.score!.counts, finishedTotal: 31 } } }))
    expect(cls(root, 'banded').length).toBe(0)
    expect(root.textContent).toContain('small sample')
  })

  const noEvidenceData = (events = makeReportFixture().events.filter((e) => e.event_type !== 'commit' && e.test_report === undefined && e.outcome.tests_passed === undefined && e.outcome.tests_failed === undefined && !(e.command_head === 'git' && e.command_sub === 'commit'))): ReportData => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((a) => a.axis === 'success' ? { ...a, raw: 0, score: 40, floorApplied: true } : a)
    return makeReportFixture({ events, score: { ...base.score!, axes, weakest: 'success' } })
  }

  test('an area with the data\'s own missingReason shows that reason and no number, on any axis', () => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((a) => a.axis === 'quality' ? { ...a, missingReason: 'No test result was recorded for these tasks.' } : a)
    const root = renderAt('#score', makeReportFixture({ score: { ...base.score!, axes } }))
    const row = cls(root, 'tm-meter-row').find((r) => r.textContent.includes('Quality'))!
    expect(row.textContent).toContain('Not measured yet: No test result was recorded for these tasks.')
    expect(cls(row, 'tm-meter-value').length).toBe(0)
  })

  test('Success held at the floor with no commit or test evidence shows Not measured yet, no number, no bar', () => {
    const root = renderAt('#score', noEvidenceData())
    const rows = cls(root, 'tm-meter-row')
    const success = rows.find((r) => r.textContent.includes('Success'))!
    expect(success.textContent).toContain('Not measured yet')
    expect(success.textContent).toContain('No commit or test result was recorded, so finishing cannot be checked.')
    expect(cls(success, 'tm-meter-value').length).toBe(0)
    expect(cls(success, 'tm-meter-mark').length).toBe(0)
    expect(cls(success, 'tm-meter-usual').length).toBe(0)
    expect(cls(success, 'tm-meter-track').length).toBe(0)
  })

  test('the headline does not name Success as weakest when Success is not measured', () => {
    const root = renderAt('#score', noEvidenceData())
    const headline = cls(root, 'tm-answer-h')[0].textContent
    expect(headline).not.toContain('Success')
    expect(headline).toContain('is holding you back.')
  })

  test('Success at the floor with commit evidence still shows its number', () => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((a) => a.axis === 'success' ? { ...a, raw: 0.1, score: 40, floorApplied: true } : a)
    const root = renderAt('#score', makeReportFixture({ score: { ...base.score!, axes } }))
    const success = cls(root, 'tm-meter-row').find((r) => r.textContent.includes('Success'))!
    expect(cls(success, 'tm-meter-value')[0].textContent).toBe('40')
  })

  test('a usual far above the composite does not change the grade letter', () => {
    const grade = (usual: number | null): string => cls(renderAt('#score', makeReportFixture({ usualScore: usual })), 'tm-score-grade')[0].textContent
    expect(grade(66)).toBe('B')
    expect(grade(99)).toBe('B')
    expect(grade(10)).toBe('B')
    expect(grade(null)).toBe('B')
  })

  test('headline includes the composite, the grade and the usual comparison', () => {
    const root = renderAt('#score')
    const headline = cls(root, 'tm-answer-h')[0]
    expect(headline.textContent).toContain('72, a B')
    expect(headline.textContent).toContain('6 points above your usual 66')
    expect(headline.textContent).toContain('is holding you back.')
    // the same question as Overview: both pages answer it with the same number
    expect(cls(root, 'tm-answer-q')[0].textContent).toBe(OVERVIEW_V1_WORDS.question)
    expect(OVERVIEW_V1_WORDS.question).toBe('How is my agent doing?')
  })

  test('early estimate hover note shows at 19 tasks and is hidden at 20 tasks', () => {
    const base = makeReportFixture()
    const score19 = {
      ...base.score!,
      earlyEstimate: true,
      counts: { ...base.score!.counts, finishedTotal: 19, neededTotal: 20 },
    }
    const root19 = renderAt('#score', makeReportFixture({ score: score19 }))
    const early19 = cls(root19, 'tm-hover-wrap').find((w) => w.children[0]?.textContent === 'Early estimate')
    expect(early19).toBeDefined()
    const btn19 = early19!.children[0]
    const tip19 = early19!.children[1]
    expect(tip19.attributes.hidden).toBe('')
    btn19.dispatch('focus')
    expect(tip19.attributes.hidden).toBeUndefined()
    // the score counts its own tasks by its own rule, and says that rule; it does not call them finished
    expect(tip19.textContent).toContain('A normal score needs 20 scored tasks across your projects. You have 19. A scored task finished (the task ended in a commit, or a test passed after its last failure, and you did not correct it) or ran at least 3 tool calls.')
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

  test('clicking a meter row changes the right column title', () => {
    const root = renderAt('#score')
    const qualityRow = cls(root, 'tm-meter-row').find((n) => n.textContent.startsWith('Quality'))
    expect(qualityRow).toBeDefined()
    qualityRow!.dispatch('click')
    const title = cls(root, 'tm-score-detail-h')[0]
    expect(title.textContent).toContain('Quality 83')
  })

  test('a grade held back by a weak area says so beside the grade, by name', () => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((x) => x.axis === 'autonomy' ? { ...x, score: 32, weight: 10, dropped: null, n: 11 } : x)
    const root = renderAt('#score', makeReportFixture({ score: { ...base.score!, composite: 83, grade: 'C', axes } }))
    expect(cls(root, 'tm-score-summary')[0].textContent).toContain('Grade held back by Autonomy at 32 of 100')
  })

  test('Autonomy names what pulled it down and one thing to do, and says what it counts', () => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((x) => x.axis === 'autonomy' ? { ...x, score: 32, weight: 10, dropped: null, n: 11 } : x)
    const root = renderAt('#score', makeReportFixture({ score: { ...base.score!, axes } }))
    cls(root, 'tm-meter-row').find((n) => n.textContent.startsWith('Autonomy'))!.dispatch('click')
    const text = cls(root, 'tm-score-detail')[0].textContent
    expect(text).toContain('Steps the agent took for each time you had to step in')
    expect(text).toMatch(/\d+ corrections?, \d+ permission prompts? and \d+ questions?/)
    expect(text).not.toContain('No single pattern pulls Autonomy down')
  })

  test('an area level with your usual but falling week on week does not say level with usual', () => {
    const base = makeReportFixture()
    const wk = (v: number) => ({ ...base.score!, axes: base.score!.axes.map((x) => x.axis === 'focus' ? { ...x, score: v } : x) })
    const root = renderAt('#score', makeReportFixture({ scoresByScope: { ...base.scoresByScope, session: { s1: wk(54), s2: wk(54), s3: wk(54), s4: wk(54), s5: wk(54) }, week: { '2026-W49': wk(70), '2026-W50': wk(60), '2026-W51': wk(54) } } }))
    const row = cls(root, 'tm-meter-row').find((n) => n.textContent.startsWith('Focus'))!
    expect(row.textContent).not.toContain('level with usual')
    expect(row.textContent).toContain('falling')
  })

  test('Focus names its loops and redone work, and the source line says in words how it was found', () => {
    const base = makeReportFixture()
    const failureModes = [
      ...base.failureModes.filter((m) => m.id !== 'loop' && m.id !== 'rework'),
      { ...base.failureModes[0], id: 'loop', count: 3 },
      { ...base.failureModes[0], id: 'rework', count: 14 },
    ]
    const root = renderAt('#score', makeReportFixture({ failureModes }))
    cls(root, 'tm-meter-row').find((n) => n.textContent.startsWith('Focus'))!.dispatch('click')
    const text = cls(root, 'tm-score-detail')[0].textContent
    // "loop" is kept for the test, fix, test loop on Work
    expect(text).toContain('3 repeated failing steps, 14 redone')
    expect(text).not.toContain('No single pattern pulls Focus down')
    // never a bare trust word: "26 tasks, checked." means nothing to a reader
    expect(text).not.toMatch(/tasks?, checked\./)
    expect(text).toMatch(/tasks?, counted from your logs/)
  })

  test('a link to the method page exists', () => {
    const root = renderAt('#score')
    const link = all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#score/method')
    expect(link.length).toBeGreaterThan(0)
    expect(link[0].textContent).toContain('How is this worked out?')
  })

  test('shows the usual tick and a delta when 3 sessions have the axis', () => {
    const base = makeReportFixture()
    const withAxis = (score: number) => ({
      ...base.score!,
      axes: base.score!.axes.map((a) => a.axis === 'success' ? { ...a, score } : a),
    })
    const sessions = {
      s1: withAxis(60),
      s2: withAxis(70),
      s3: withAxis(80),
    }
    const root = renderAt('#score', makeReportFixture({ scoresByScope: { session: sessions, week: {} } }))
    expect(cls(root, 'tm-meter-usual').length).toBeGreaterThan(0)
    expect(cls(root, 'tm-meter-delta').length).toBeGreaterThan(0)
  })

  test('no usual tick and no delta with fewer than 3 sessions', () => {
    const root = renderAt('#score')
    expect(cls(root, 'tm-meter-usual').length).toBe(0)
    expect(cls(root, 'tm-meter-delta').length).toBe(0)
  })

  test('trend shows after 3 weeks with scores, and says how many so far before that', () => {
    const base = makeReportFixture()
    const one = renderAt('#score', makeReportFixture({ scoresByScope: { session: {}, week: { '2026-W51': base.score! } } }))
    expect(one.textContent).toContain('Trend appears after 3 weeks with scores (1 so far).')

    const three = renderAt('#score', makeReportFixture({
      scoresByScope: {
        session: {},
        week: {
          '2026-W49': base.score!,
          '2026-W50': base.score!,
          '2026-W51': base.score!,
        },
      },
    }))
    expect(all(three, (n) => n.nodeName === 'polyline').length).toBeGreaterThan(0)
    // each week carries its value, and the 70 and 50 lines say what they are
    const vals = all(three, (n) => (n.attributes.class ?? '') === 'tm-score-trend-val')
    expect(vals).toHaveLength(3)
    for (const v of vals) expect(v.textContent).toMatch(/^\d+$/)
    expect(all(three, (n) => (n.attributes.class ?? '') === 'tm-score-ref-label').map((t) => t.textContent)).toEqual(['70', '50'])
  })

  test('no filler: an area nothing names says so plainly, and the source line reads as a sentence', () => {
    const root = renderAt('#score')
    expect(root.textContent).not.toContain('recorded for this area')
    expect(root.textContent).toMatch(/No single pattern pulls \w+ down\.|What pulls it down/)
    expect(root.textContent).not.toMatch(/steps, counted\./)
  })

  test('the scope switch changes between Session, Project and Week scores', () => {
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
    expect(cls(root, 'tm-answer-h')[0].textContent).toContain('61, a C')

    const weekTab = all(root, (n) => n.attributes['data-scope'] === 'week')[0]
    weekTab.dispatch('click')
    expect(cls(root, 'tm-answer-h')[0].textContent).toContain('79, a B')
  })

  test('a session picker changes the composite shown to the chosen session', () => {
    const base = makeReportFixture()
    const s1 = base.events[0].session_id
    const s2 = 'session-two'
    const first = { ...base.score!, composite: 61, grade: 'C' as const, computedAt: 2 }
    const second = { ...base.score!, composite: 79, grade: 'B' as const, computedAt: 1 }
    const data = makeReportFixture({
      sessionNames: { ...base.sessionNames, [s1]: 'First session', [s2]: 'Second session' },
      scoresByScope: { session: { [s1]: first, [s2]: second }, week: {} },
    })
    const root = renderAt('#score', data)
    all(root, (n) => n.attributes['data-scope'] === 'session')[0].dispatch('click')
    expect(cls(root, 'tm-answer-h')[0].textContent).toContain('61, a C')

    const picker = all(root, (n) => n.nodeName === 'select' && n.attributes['data-control'] === 'session-pick')[0]
    expect(picker).toBeDefined()
    const options = all(picker, (n) => n.nodeName === 'option')
    expect(options.map((o) => o.textContent)).toContain('Second session')
    picker.value = s2
    picker.dispatch('change')
    expect(cls(root, 'tm-answer-h')[0].textContent).toContain('79, a B')
  })

  test('a week picker changes the composite shown to the chosen week', () => {
    const base = makeReportFixture()
    const data = makeReportFixture({
      scoresByScope: {
        session: {},
        week: {
          '2026-W50': { ...base.score!, composite: 58, grade: 'D' as const },
          '2026-W51': { ...base.score!, composite: 79, grade: 'B' as const },
        },
      },
    })
    const root = renderAt('#score', data)
    all(root, (n) => n.attributes['data-scope'] === 'week')[0].dispatch('click')
    const picker = all(root, (n) => n.nodeName === 'select' && n.attributes['data-control'] === 'week-pick')[0]
    expect(picker).toBeDefined()
    expect(all(picker, (n) => n.nodeName === 'option')[0].attributes.value).toBe('2026-W51')
    picker.value = '2026-W50'
    picker.dispatch('change')
    expect(cls(root, 'tm-answer-h')[0].textContent).toContain('58, a D')
  })

  test('scoring mode dropdown recomputes immediately to scoresByMode.research', () => {
    const root = renderAt('#score')
    const select = all(root, (n) => n.nodeName === 'select' && n.attributes['data-control'] === 'scoring-mode')[0]
    expect(select).toBeDefined()
    select.value = 'research'
    select.dispatch('change')
    expect(root.textContent).toContain('70')
    expect(root.textContent).toContain('not used in this mode')
  })

  test('a dropped success axis explains why it is not measured', () => {
    const base = makeReportFixture()
    const root = renderAt('#score', makeReportFixture({
      score: {
        ...base.score!,
        axes: base.score!.axes.map((a) => a.axis === 'success' ? { ...a, score: null, dropped: 'no-data' as const } : a),
      },
    }))
    expect(root.textContent).toContain('needs commits, recorded from 0.9.0-beta.2')
  })

  test('the right column has no radar and the old benchmark tab is gone', () => {
    const root = renderAt('#score')
    expect(all(root, (n) => (n.attributes.class ?? '').includes('radar')).length).toBe(0)
    expect(all(root, (n) => n.nodeName === 'button' && n.textContent === 'Against public benchmarks').length).toBe(0)
  })

  test('handles score: null with a designed empty state', () => {
    const root = renderAt('#score', makeReportFixture({ score: null, scoresByMode: { build: null, fix: null, research: null, ops: null } }))
    expect(root.textContent).toContain('Not scored yet.')
    expect(cls(root, 'tm-meter-row').length).toBe(0)
  })

  test('judgeId empty shows the judge-off note with a settings link', () => {
    const base = makeReportFixture()
    const noJudgeScore = { ...base.score!, judgeId: '' }
    const root = renderAt('#score', makeReportFixture({ score: noJudgeScore }))
    // one name, the AI check, on every page
    expect(root.textContent).toContain('The AI check is off, so the parts it would judge are left out.')
    expect(all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#settings/judge').length).toBeGreaterThan(0)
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

  test('each area row carries data-axis-select, the hook the screenshot tool clicks', () => {
    const root = renderAt('#score')
    const hooks = all(root, (n) => n.attributes['data-axis-select'] !== undefined).map((n) => n.attributes['data-axis-select'])
    expect(hooks).toContain('focus')
    expect(hooks).toHaveLength(6)
  })
})

describe('ScorePage: an area that holds the score back says why and where to look', () => {
  const lowAutonomy = (): ReportData => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((a) => a.axis === 'autonomy' ? { ...a, raw: 0.2, score: 20, weight: 0.15, n: 11, dropped: null } : a)
    return makeReportFixture({ score: { ...base.score!, axes } })
  }
  test('area scores read "N of 100"', () => {
    const text = renderAt('#score', lowAutonomy()).textContent
    expect(text).toMatch(/Autonomy \d+ of 100/)
  })

  test('autonomy shows its raw figure: all steps over all step-ins, and how it maps to 0 to 100', () => {
    const base = makeReportFixture()
    const axes = base.score!.axes.map((a) => a.axis === 'autonomy' ? { ...a, raw: 7.25, score: 20, weight: 0.15, n: 11, dropped: null } : a)
    const text = renderAt('#score', makeReportFixture({ score: { ...base.score!, axes } })).textContent
    // pooled: all steps over all step-ins, with the scale mapping beside it
    expect(text).toContain('Raw figure: 7.3 steps for each time you stepped in, across 11 scored tasks (capped at 100). On the 0 to 100 scale, 8 steps scores 40, 20 scores 70 and 50 or more scores 90 and up.')
  })

  test('autonomy quotes a correction you made and links to the corrections on Tasks', () => {
    const root = renderAt('#score', lowAutonomy())
    expect(root.textContent).toMatch(/You corrected it with: “[^”]+”/)
    const toTasks = all(root, (n) => n.nodeName === 'a' && /See your corrections/.test(n.textContent))[0]
    expect(String(toTasks?.attributes.href)).toContain('#work/tasks')
    expect(String(toTasks?.attributes.href)).toContain('filter=correction')
  })
})

describe('ScorePage: the grade scale is to scale', () => {
  test('each grade label sits at the start of its band', () => {
    const root = renderAt('#score')
    const ticks = all(root, (n) => n.attributes?.class === 'tm-grade-ticks')[0]!
    const at = (label: string): string => String(all(ticks, (n) => n.nodeName === 'span' && n.textContent === label)[0]?.attributes.style)
    expect(at('E')).toContain('left:0%')
    expect(at('D 40')).toContain('left:40%')
    expect(at('C 55')).toContain('left:55%')
    expect(at('B 70')).toContain('left:70%')
    expect(at('A 85+')).toContain('left:85%')
  })
})

describe('ScorePage: the trend names each week under its point', () => {
  const trend = () => {
    const base = makeReportFixture()
    const wk = (v: number) => ({ ...base.score!, axes: base.score!.axes.map((x) => ({ ...x, score: v })) })
    const root = renderAt('#score', makeReportFixture({ scoresByScope: { ...base.scoresByScope, week: { '2026-11-30': wk(70), '2026-12-07': wk(51), '2026-12-14': wk(34) } } }))
    return all(root, (n) => (n.attributes?.class ?? '') === 'tm-score-trend-svg')[0]!
  }

  test('each point has its week as "30 Nov" under it, at the same x', () => {
    const svg = trend()
    const dots = all(svg, (n) => n.attributes?.class === 'tm-score-trend-dot')
    const dates = all(svg, (n) => n.attributes?.class === 'tm-score-trend-date')
    expect(dates.map((d) => d.textContent)).toEqual(['30 Nov', '7 Dec', '14 Dec'])
    dates.forEach((d, i) => expect(d.attributes.x).toBe(dots[i]!.attributes.cx))
  })

  test('with many weeks no two labels in a row overlap, and the newest week is always named', () => {
    const base = makeReportFixture()
    const wk = { ...base.score!, axes: base.score!.axes.map((x) => ({ ...x, score: 60, n: 24 })) }
    for (const count of [4, 5, 9, 26]) {
      const week = Object.fromEntries(Array.from({ length: count }, (_, i) => [new Date(Date.UTC(2026, 5, 1 + i * 7)).toISOString().slice(0, 10), wk]))
      const svg = all(renderAt('#score', makeReportFixture({ scoresByScope: { ...base.scoresByScope, week } })), (n) => (n.attributes?.class ?? '') === 'tm-score-trend-svg')[0]!
      const dots = all(svg, (n) => n.attributes?.class === 'tm-score-trend-dot')
      expect(dots.length).toBe(count)
      for (const row of ['date', 'n', 'val']) {
        const spans = all(svg, (n) => n.attributes?.class === `tm-score-trend-${row}`).map((n) => {
          const x = Number(n.attributes.x)
          const w = n.textContent.length * (row === 'val' ? 7 : 5.4)
          return n.attributes['text-anchor'] === 'start' ? [x, x + w] : n.attributes['text-anchor'] === 'end' ? [x - w, x] : [x - w / 2, x + w / 2]
        })
        for (let i = 1; i < spans.length; i++) expect([count, row, spans[i]![0]! > spans[i - 1]![1]!]).toEqual([count, row, true])
        expect(all(svg, (n) => n.attributes?.class === `tm-score-trend-${row}`).at(-1)!.attributes.x).toBe(dots.at(-1)!.attributes.cx)
      }
    }
  })

  test('a value label never sits on a reference line', () => {
    const svg = trend()
    const refs = all(svg, (n) => n.attributes?.class === 'tm-score-ref').map((n) => Number(n.attributes.y1))
    for (const v of all(svg, (n) => n.attributes?.class === 'tm-score-trend-val')) {
      const y = Number(v.attributes.y)
      for (const r of refs) expect(Math.abs(y - 4 - r)).toBeGreaterThanOrEqual(6)
    }
  })
})

test('where "your usual" appears, one line says what it is, on Score and on Overview', () => {
  const means = 'Your usual is the middle of your per-session scores in this project.'
  expect(renderAt('#score').textContent).toContain(means)
  // Overview's board keeps method text in its side panel
  expect(renderAt('#overview?more=method').textContent).toContain(means)
})

test('the trend says how many tasks each week\'s value comes from, under its date and in the table', () => {
  const base = makeReportFixture()
  const withN = (n: number) => ({ ...base.score!, axes: base.score!.axes.map((a) => ({ ...a, n })) })
  const root = renderAt('#score', makeReportFixture({ scoresByScope: { session: {}, week: { '2026-W49': withN(1), '2026-W50': withN(4), '2026-W51': withN(9) } } }))
  const counts = all(root, (n) => (n.attributes.class ?? '') === 'tm-score-trend-n').map((t) => t.textContent)
  expect(counts).toEqual(['1 task', '4 tasks', '9 tasks'])
  expect(root.textContent).toContain('Tasks')
})

describe('ScorePage autonomy: prompts and denials are told apart', () => {
  test('a denial by a rule is named and said not to count, since you were not asked', () => {
    const line = SCORE_V093_WORDS.autonomyPulls(3, 0, 1, 1)
    expect(line).toContain('3 corrections, 0 permission prompts and 1 question.')
    expect(line).toContain('The 1 permission denial on Evidence was a rule refusing a call, not a prompt you answered, so it is not counted here.')
  })
  test('without denials the sentence says nothing about them', () => {
    expect(SCORE_V093_WORDS.autonomyPulls(3, 0, 1, 0)).not.toContain('denial')
    expect(SCORE_V093_WORDS.autonomyPulls(3, 0, 1)).not.toContain('denial')
  })
})

test('on the demo page the AI check line says its answers are samples; on a real report it does not', () => {
  const base = makeReportFixture()
  const line = (demo: boolean) => renderAt('#score', makeReportFixture({ demo, score: { ...base.score!, judgeId: 'j' } })).textContent
  expect(line(true)).toContain('AI-judged with sample answers · ')
  expect(line(false)).toContain('AI-judged · ')
})
