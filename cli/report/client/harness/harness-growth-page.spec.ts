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

describe('Harness · Growth', () => {
  test('asks its question and answers from the last measured round', () => {
    const root = renderAt('#harness/growth?sample=1')
    expect(byClass(root, 'tm-answer-q')[0].textContent).toBe('Is my harness getting better?')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toBe('Round 9: 61% of unseen tasks finished, up from 18% with no fixes added.')
    const sub = byClass(root, 'tm-answer-sub')[0].textContent
    expect(sub).toContain('6 fixes kept, 2 removed.')
    expect(sub).toContain('Same model, same tasks, same limits.')
    expect(sub).toContain('spread across 3 runs')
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

  test('the table has one row per round, and "Show on stage" keeps ?sample=1', () => {
    const root = renderAt('#harness/growth?sample=1')
    const table = byClass(root, 'tm-hgrow-table')[0]
    expect(table.nodeName).toBe('details')
    expect(all(table, (n) => n.nodeName === 'tr' ).length).toBe(11)
    const body = all(table, (n) => n.nodeName === 'tbody')[0]
    expect(body.children.length).toBe(10)
    const link = byClass(root, 'tm-hgrow-stage')[0]
    expect(link.textContent).toBe('Show full screen ›')
    expect(link.attributes.href).toBe('#problems/stage?sample=1')
    expect(all(root, (n) => n.attributes.href === '#problems/mistakes?sample=1').length).toBe(1)
  })

  test('three strips: tokens, repeat rate, done by code', () => {
    const root = renderAt('#harness/growth?sample=1')
    const strips = byClass(root, 'tm-hgrow-strip')
    expect(strips.map((s) => byClass(s, 'tm-hgrow-strip-label')[0].textContent)).toEqual(['Tokens per finished task', 'Repeat rate', 'Done by code'])
    expect(strips.map((s) => byClass(s, 'tm-hgrow-strip-change')[0].textContent)).toEqual(['41k → 12k', '34% → 9%', '0% → 37%'])
    expect(strips[2].textContent).toContain('steps run as code, not the model')
    expect(all(strips[2], (n) => n.attributes.stroke === 'var(--good)').length).toBe(1)
  })

  test('the footnote adds up the learning cost', () => {
    const d = HarnessSample.data()
    const sum = d.rounds.reduce((n, r) => n + (r.learningTokens ?? 0), 0)
    const foot = byClass(renderAt('#harness/growth?sample=1'), 'tm-hgrow-foot')[0].textContent
    expect(foot).toContain('Hollow red pins were tried and removed')
    expect(foot).toContain(`${sum.toLocaleString('en-US')} tokens over 10 rounds`)
    const none = HarnessSample.data()
    none.rounds = none.rounds.map((r) => ({ ...r, learningTokens: null }))
    expect(byClass(renderAt('#harness/growth', none), 'tm-hgrow-foot')[0].textContent).not.toContain('Learning cost')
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
    expect(byClass(root, 'tm-answer-sub')[0].textContent).toContain('No run of the agent without fixes yet')
    expect(byClass(root, 'tm-hgchart-reflabel').map((t) => t.textContent).join()).not.toContain('agent with no fixes')
  })

  test('a round with no token figure leaves a gap in the strip, never a 0', () => {
    const d = HarnessSample.data()
    d.rounds[4] = { ...d.rounds[4], tokensPerFinished: null }
    const root = renderAt('#harness/growth', d)
    const strip = byClass(root, 'tm-hgrow-strip')[0]
    expect(all(strip, (n) => n.nodeName === 'path')[0].attributes.d.match(/M/g)?.length).toBe(2)
    expect(byClass(strip, 'tm-hgrow-strip-change')[0].textContent).toBe('41k → 12k')
    const body = all(byClass(root, 'tm-hgrow-table')[0], (n) => n.nodeName === 'tbody')[0]
    expect(body.children[4].textContent).toContain('Not measured yet')
  })

  test('all values missing: "Not measured yet" and no sparkline', () => {
    const d = HarnessSample.data()
    d.rounds = d.rounds.map((r) => ({ ...r, codeShare: null }))
    const strip = byClass(renderAt('#harness/growth', d), 'tm-hgrow-strip')[2]
    expect(byClass(strip, 'tm-hgrow-strip-change')[0].textContent).toBe('Not measured yet')
    expect(all(strip, (n) => n.nodeName === 'svg').length).toBe(0)
  })

  test('without harness data: the empty state, no chart', () => {
    const root = renderAt('#harness/growth')
    expect(byClass(root, 'tm-empty-state').length).toBe(1)
    expect(byClass(root, 'tm-hgchart').length).toBe(0)
  })
  test('logs only, no rounds: says what this version can do now, with a command', () => {
    const d = { ...HarnessSample.data(), source: 'recorded' as const, rounds: [], baseline: null, fixes: [] }
    const root = renderAt('#harness/growth', d)
    // one plain line on what it will show, then where to go now; nothing said twice
    expect(root.textContent).toContain('Coming soon: this page will show how much your agent improves as fixes are added and tested. See Mistakes for now.')
    expect(root.textContent).toMatch(/npx tracemill@beta gaps \S+/)
    expect(root.textContent).not.toContain('Not measured yet')
    expect(root.textContent).not.toContain('No run of the agent without fixes')
    expect(root.textContent).not.toContain('The curve needs')
    expect(root.textContent.split('Coming soon').length).toBe(2)
  })

  test('with nothing to plot, it offers no full-screen view and points to Mistakes', () => {
    const d = { ...HarnessSample.data(), source: 'recorded' as const, rounds: [], baseline: null, fixes: [] }
    const root = renderAt('#harness/growth', d)
    expect(root.textContent).not.toContain('Show full screen')
    expect(all(root, (n) => String(n.attributes.href ?? '').startsWith('#problems/mistakes') && n.textContent.length > 0).length).toBeGreaterThan(0)
  })
})
