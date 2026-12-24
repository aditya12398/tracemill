import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { DefaultPages } from '../default-pages'
import { ReportShell } from '../report-shell'
import type { HarnessData } from './harness-data'
import { HarnessSample } from './harness-sample'

const g = globalThis as Record<string, unknown>
let saved: unknown[]

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
const cls = (n: FakeNode, c: string): boolean => String(n.attributes.class ?? '').split(/\s+/).includes(c)
const byClass = (n: FakeNode, c: string): FakeNode[] => all(n, (x) => cls(x, c))

function renderAt(hash: string, harness?: HarnessData): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const data = harness ? { ...makeReportFixture(), harness } as ReportData : makeReportFixture()
  ReportShell.render(root as unknown as HTMLElement, data, DefaultPages.create())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window, g.matchMedia]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
  g.matchMedia = () => ({ matches: true })
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window, g.matchMedia] = saved
})

const SAMPLE = '#problems/growth?sample=1'
/** the page with "How this is worked out" open */
const panelAt = (harness?: HarnessData, hash = '#problems/growth?sample=1'): FakeNode =>
  byClass(renderAt(`${hash}${hash.includes('?') ? '&' : '?'}more=method`, harness), 'tm-side-panel')[0]

describe('Harness · Growth', () => {
  test('asks its question and answers from the last measured round', () => {
    const root = renderAt('#harness/growth?sample=1')
    expect(byClass(root, 'tm-answer-q')[0].textContent).toBe('Is my harness getting better?')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toBe('Round 9: 61% of unseen tasks finished, up from 18% with no fixes added.')
    expect(byClass(root, 'tm-answer-sub').length).toBe(0)
    const panel = panelAt().textContent
    expect(panel).toContain('6 fixes kept, 2 removed.')
    expect(panel).toContain('Same model, same tasks, same limits.')
    expect(panel).toContain('spread across 3 runs')
    expect(panel).toContain('Example agent with a small model')
  })

  test('four big numbers, each named, with where it came from', () => {
    const root = renderAt(SAMPLE)
    expect(byClass(root, 'tm-num').slice(0, 4).map((n) => n.textContent)).toEqual(['61%', '12k', '9%', '37%'])
    expect(byClass(root, 'tm-num-label').slice(0, 4).map((n) => n.textContent)).toEqual([
      'unseen tasks finished, up from 18%', 'tokens per finished task, down from 41k',
      'mistakes already seen before, down from 34%', 'steps run as code, not the model, up from 0%',
    ])
  })

  test('a number that was never measured reads "not measured", never 0', () => {
    const d = HarnessSample.data()
    d.rounds = d.rounds.map((r) => ({ ...r, codeShare: null }))
    const root = renderAt('#problems/growth', d)
    expect(byClass(root, 'tm-num')[3].textContent).toBe('not measured')
    expect(byClass(root, 'tm-num-label')[3].textContent).toBe('steps run as code, not the model')
  })

  test('the first pick is the kept fix with the largest measured gain, with its story', () => {
    const picked = byClass(renderAt(SAMPLE), 'tm-hg-fix')[0]
    const text = picked.textContent
    expect(text).toContain('Tool: run one test')
    expect(text).toContain('added in round 6 · still in use')
    expect(byClass(picked, 'tm-num').map((n) => n.textContent)).toEqual(['36%', '47%'])
    expect(text).toContain('+5 to +12 points on unseen tasks.')
    expect(text).toContain('Up 11 points, inside the expected range.')
    expect(byClass(picked, 'tm-hg-when').map((n) => n.textContent)).toEqual(['round 4', 'round 5', 'round 6', 'round 7'])
    expect(byClass(picked, 'tm-hg-note').map((n) => n.textContent)).toEqual([
      'seen in the logs of failed tasks', 'unseen tasks finished: 36% before', 'built with its own tests, then proven', 'enforced: warns first, then acts',
    ])
    const code = all(picked, (n) => n.nodeName === 'a' && n.textContent === 'See its code ›')[0]
    expect(code.attributes.href).toBe('#problems/mistakes/one-test?sample=1')
  })

  test('?fix= picks that fix; a pin links to it and the picked one says so', () => {
    const root = renderAt(`${SAMPLE}&fix=read-first`)
    const picked = byClass(root, 'tm-hg-fix')[0].textContent
    expect(picked).toContain('Hint: read before editing')
    expect(picked).toContain('added in round 5 · removed in round 6')
    expect(picked).toContain('Down 2 points, below the expected range.')
    const pins = byClass(root, 'tm-hgchart-pinwrap')
    expect(pins.map((p) => p.attributes.href)).toContain('#problems/growth?sample=1&fix=safe-edit')
    expect(pins.every((p) => p.attributes.tabindex === '0' && String(p.attributes['aria-label']).length > 0)).toBe(true)
    expect(pins.filter((p) => p.attributes['aria-current'] === 'true').map((p) => p.attributes['data-fix'])).toEqual(['read-first'])
    expect(byClass(renderAt(`${SAMPLE}&fix=nothing`), 'tm-hg-fix')[0].textContent).toContain('Tool: run one test')
  })

  test('the panel lists the kept and removed fixes and links to Mistakes and the full screen', () => {
    const panel = panelAt()
    expect(byClass(panel, 'tm-hg-kept')[0].children.length).toBe(6)
    expect(byClass(panel, 'tm-hg-removed')[0].textContent).toContain('Hint: map of long files')
    const hrefs = all(panel, (n) => n.nodeName === 'a').map((a) => a.attributes.href)
    expect(hrefs).toContain('#problems/mistakes?sample=1')
    expect(hrefs).toContain('#problems/stage?sample=1')
  })

  test('says "down from" when the harness got worse', () => {
    const d = HarnessSample.data()
    d.rounds[9] = { ...d.rounds[9], finished: { ...d.rounds[9].finished!, mean: 0.1, lo: 0.08, hi: 0.12 } }
    expect(byClass(renderAt('#harness/growth', d), 'tm-answer-h')[0].textContent).toContain('10% of unseen tasks finished, down from 18% with no fixes added.')
  })

  test('draws one pin per fix with an added round, and removed fixes are hollow', () => {
    const d = HarnessSample.data()
    const root = renderAt('#harness/growth?sample=1')
    expect(byClass(root, 'tm-hgchart-pinwrap').length).toBe(d.fixes.length)
    expect(byClass(root, 'hollow').length).toBe(2)
    expect(byClass(root, 'tm-hgchart-pin-sub').every((s) => s.textContent.startsWith('removed in round'))).toBe(true)
  })

  test('the table has one row per round, and "Show full screen" keeps ?sample=1', () => {
    const table = byClass(panelAt(), 'tm-hgrow-table')[0]
    expect(table.nodeName).toBe('details')
    expect(all(table, (n) => n.nodeName === 'tr' ).length).toBe(11)
    const body = all(table, (n) => n.nodeName === 'tbody')[0]
    expect(body.children.length).toBe(10)
    const link = byClass(renderAt(SAMPLE), 'tm-hgrow-stage')[0]
    expect(link.textContent).toBe('Show full screen ›')
    expect(link.attributes.href).toBe('#problems/stage?sample=1')
    expect(all(panelAt(), (n) => n.attributes.href === '#problems/mistakes?sample=1').length).toBe(1)
  })

  test('three strips in the panel: tokens, repeat rate, done by code', () => {
    const root = panelAt()
    const strips = byClass(root, 'tm-hgrow-strip')
    expect(strips.map((s) => byClass(s, 'tm-hgrow-strip-label')[0].textContent)).toEqual(['Tokens per finished task', 'Repeat rate', 'Done by code'])
    expect(strips.map((s) => byClass(s, 'tm-hgrow-strip-change')[0].textContent)).toEqual(['41k → 12k', '34% → 9%', '0% → 37%'])
    expect(strips[2].textContent).toContain('steps run as code, not the model')
    expect(all(strips[2], (n) => n.attributes.stroke === 'var(--good)').length).toBe(1)
  })

  test('the panel says what red pins mean and adds up the learning cost', () => {
    const d = HarnessSample.data()
    const sum = d.rounds.reduce((n, r) => n + (r.learningTokens ?? 0), 0)
    const foot = byClass(panelAt(), 'tm-hgrow-foot')[0].textContent
    expect(foot).toContain('Hollow red pins were tried and removed')
    expect(foot).toContain(`${sum.toLocaleString('en-US')} tokens over 10 rounds`)
    const none = HarnessSample.data()
    none.rounds = none.rounds.map((r) => ({ ...r, learningTokens: null }))
    expect(byClass(panelAt(none, '#problems/growth'), 'tm-hgrow-foot')[0].textContent).not.toContain('Learning cost')
  })

  test('fewer than 3 rounds: no chart, only the numbers that exist and when the curve starts', () => {
    const d = HarnessSample.data()
    d.rounds = d.rounds.slice(0, 2)
    const root = renderAt('#harness/growth', d)
    expect(byClass(root, 'tm-hgchart').length).toBe(0)
    expect(all(root, (n) => n.nodeName === 'path').length).toBe(0)
    const early = byClass(root, 'tm-hgrow-early')[0].textContent
    expect(early).toContain('Too early for a curve.')
    expect(early).toContain('The curve needs a run of your agent with no fixes added, then three rounds in which a fix is added and tested.')
    expect(early).not.toMatch(/\bround 3\b/)
    expect(early).toContain('Round 1: 20%')
  })

  test('no baseline: says so and never shows a 0% or a comparison', () => {
    const d = HarnessSample.data()
    d.baseline = null
    d.rounds = d.rounds.slice(0, 2)
    const early = renderAt('#harness/growth', d)
    expect(byClass(early, 'tm-hgrow-early')[0].textContent).toContain('No run of the agent without fixes yet, so there is nothing to compare against.')
    expect(early.textContent).not.toMatch(/(^|\D)0%/)
    const full = HarnessSample.data()
    full.baseline = null
    const root = renderAt('#harness/growth', full)
    expect(byClass(root, 'tm-answer-h')[0].textContent).toBe('Round 9: 61% of unseen tasks finished.')
    expect(panelAt(full, '#harness/growth').textContent).toContain('No run of the agent without fixes yet')
    expect(byClass(root, 'tm-num-label')[0].textContent).toBe('unseen tasks finished')
    expect(byClass(root, 'tm-hgchart-reflabel').map((t) => t.textContent).join()).not.toContain('No fixes')
  })

  test('a round with no token figure leaves a gap in the strip, never a 0', () => {
    const d = HarnessSample.data()
    d.rounds[4] = { ...d.rounds[4], tokensPerFinished: null }
    const root = panelAt(d, '#harness/growth')
    const strip = byClass(root, 'tm-hgrow-strip')[0]
    expect(all(strip, (n) => n.nodeName === 'path')[0].attributes.d.match(/M/g)?.length).toBe(2)
    expect(byClass(strip, 'tm-hgrow-strip-change')[0].textContent).toBe('41k → 12k')
    const body = all(byClass(root, 'tm-hgrow-table')[0], (n) => n.nodeName === 'tbody')[0]
    expect(body.children[4].textContent).toContain('Not measured yet')
  })

  test('all values missing: "Not measured yet" and no sparkline', () => {
    const d = HarnessSample.data()
    d.rounds = d.rounds.map((r) => ({ ...r, codeShare: null }))
    const strip = byClass(panelAt(d, '#harness/growth'), 'tm-hgrow-strip')[2]
    expect(byClass(strip, 'tm-hgrow-strip-change')[0].textContent).toBe('Not measured yet')
    expect(all(strip, (n) => n.nodeName === 'svg').length).toBe(0)
  })

  test('without harness data: coming soon, no chart', () => {
    const root = renderAt('#harness/growth')
    expect(byClass(root, 'tm-soon').length).toBe(1)
    expect(byClass(root, 'tm-hgchart').length).toBe(0)
  })

  test('logs only, no rounds: coming soon once; what this version can do now is in the sample panel, with the command', () => {
    const d = { ...HarnessSample.data(), source: 'recorded' as const, rounds: [], baseline: null, fixes: [] }
    const root = renderAt('#harness/growth', d)
    expect(root.textContent).toContain('This page will show how much your agent improves as fixes are added and tested.')
    expect(root.textContent).not.toContain('Not measured yet')
    expect(root.textContent).not.toContain('No run of the agent without fixes')
    expect(root.textContent).not.toContain('The curve needs')
    expect(root.textContent).not.toContain('Show full screen')
    expect(root.textContent.split('Coming soon').length).toBe(2)
    expect(panelAt(d).textContent).toMatch(/npx tracemill@beta gaps \S+/)
    expect(all(panelAt(d), (n) => n.attributes.href === '#problems/mistakes?sample=1').length).toBe(1)
  })
})
