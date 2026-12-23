import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { ReportData } from '../../report-data'
import { ReportShell } from '../report-shell'
import { HarnessSample } from './harness-sample'
import { RetiredRoute } from '../../fixtures/retired-route'

RetiredRoute.open()

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
const hasClass = (n: FakeNode, c: string): boolean => String(n.attributes.class ?? '').split(/\s+/).includes(c)
const byClass = (r: FakeNode, c: string): FakeNode[] => all(r, (n) => hasClass(n, c))

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), RetiredRoute.harnessPages())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
})
afterEach(() => { ;[g.document, g.location, g.localStorage, g.window] = saved })

describe('Harness · Gaps', () => {
  test('the headline names the top proven gap and its tasks lost', () => {
    const root = renderAt('#harness/gaps?sample=1')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toContain('Edit left a file that does not parse: lost 14 tasks.')
    expect(byClass(root, 'tm-answer-q')[0].textContent).toBe('What is my harness missing?')
  })

  test('an observed gap says "seen in" and never "lost"; the model limit is last and not red', () => {
    const root = renderAt('#harness/gaps?sample=1')
    const rows = byClass(root, 'tm-gaps-row')
    expect(rows.length).toBe(5)
    const observed = rows.find((r) => r.textContent.includes('Did not read the file'))!
    expect(observed.textContent).toContain('seen in 11 tasks')
    expect(observed.textContent).not.toContain('lost')
    const last = rows[rows.length - 1]
    expect(last.textContent).toContain('model limit')
    expect(byClass(last, 'lost').length).toBe(0)
    expect(byClass(last, 'limit').length).toBeGreaterThan(0)
    expect(root.textContent).toContain('Model limit is grey')
  })

  test('proof ticks equal the run count and the row expands to the run ids', () => {
    const root = renderAt('#harness/gaps?sample=1')
    const first = byClass(root, 'tm-gaps-item')[0]
    expect(byClass(first, 'tm-gaps-tick').length).toBe(9)
    const detail = byClass(first, 'tm-gaps-detail')[0]
    expect('hidden' in detail.attributes).toBe(true)
    const button = byClass(first, 'tm-gaps-row')[0]
    button.dispatch('click')
    expect('hidden' in detail.attributes).toBe(false)
    expect(button.attributes['aria-expanded']).toBe('true')
    expect(detail.textContent).toContain('r2-t3')
    expect(detail.textContent).toContain('182,000 tokens spent on these failures')
  })

  test('a gap with no tokens figure says it is not measured', () => {
    const root = renderAt('#harness/gaps?sample=1')
    const observed = byClass(root, 'tm-gaps-item').find((i) => i.textContent.includes('Did not read the file'))!
    expect(byClass(observed, 'tm-gaps-detail')[0].textContent).toContain('Tokens spent on these failures: not measured yet') // requirement changed: the figure that is missing is named
    expect(byClass(observed, 'tm-gaps-tick').length).toBe(0)
  })

  test('empty gaps and missing data show designed empty states', () => {
    expect(byClass(renderAt('#harness/gaps'), 'tm-empty-state').length).toBe(1)
    const none = renderAt('#harness/gaps', { harness: { ...HarnessSample.data(), gaps: [] } } as Partial<ReportData>)
    expect(none.textContent).toContain('No gaps found yet.')
  })

  test('hostile failure text stays text', () => {
    const data = HarnessSample.data()
    data.gaps[0] = { ...data.gaps[0], failure: '<b>x</b>' }
    const root = renderAt('#harness/gaps', { harness: data } as Partial<ReportData>)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'b').length).toBe(0)
  })
  test('plain words: no internal labels for an unproven gap', () => {
    const d = HarnessSample.data()
    d.gaps = d.gaps.map((g) => ({ ...g, basis: 'observed' as const, tasksLost: null, runs: [], part: g.part === 'model-limit' ? 'unknown' : g.part }))
    const root = renderAt('#harness/gaps', { harness: d } as Partial<ReportData>)
    const text = root.textContent
    expect(text).not.toContain('No run ids')
    expect(text).not.toContain('What was missing')
    expect(text).not.toMatch(/\bobserved\b/)
    expect(text).not.toMatch(/\bunknown\b/)
    expect(text).toContain('seen in logs')
    expect(text).toContain('Not run again yet')
  })

  test('a gap says what could help and gives the command that lists every gap with its fix', () => {
    const d = HarnessSample.data()
    d.gaps = [{ ...d.gaps[0]!, failure: 'Bash pytest failed', part: 'check', basis: 'observed', tasksLost: null, runs: [], advice: 'a check that runs right after each edit' }]
    const root = renderAt('#harness/gaps', { harness: d, caseName: 'demo-shop' } as Partial<ReportData>)
    expect(root.textContent).toContain('Could help: a check that runs right after each edit.')
    expect(root.textContent).toContain('npx tracemill@beta gaps demo-shop')
  })
})

describe('HarnessGapsPage: one stance and only concrete gaps', () => {
  test('gaps whose cause is not clear sit in one line under the list, not as rows', () => {
    const d = HarnessSample.data()
    d.gaps = [
      { ...d.gaps[0]!, failure: 'Bash pytest failed', part: 'check', basis: 'observed', tasksLost: null, runs: [], tasksHit: 5, advice: 'the one failing test alone' },
      { ...d.gaps[0]!, failure: 'Step hit a tool error', part: 'unknown', basis: 'observed', tasksLost: null, runs: [], tasksHit: 2, advice: undefined },
    ]
    const root = renderAt('#harness/gaps', { harness: d } as Partial<ReportData>)
    expect(all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-gaps-item')).length).toBe(1)
    expect(root.textContent).toContain('1 gap seen in the logs')
    expect(root.textContent).toContain('Not clear yet: Step hit a tool error (in 2 tasks).')
  })
  test('a failing test is called normal work on the way to a pass; it is listed because the same failure came back', () => {
    const root = renderAt('#harness/gaps?sample=1')
    expect(root.textContent).toContain('A failing test is often normal work on the way to a pass')
  })
  test('the token figure says what it counts', () => {
    const d = HarnessSample.data()
    d.gaps = [{ ...d.gaps[0]!, part: 'check', tokensSpent: 8460 }]
    const root = renderAt('#harness/gaps', { harness: d } as Partial<ReportData>)
    expect(root.textContent).toContain("8,460 tokens spent on these failures, counting the agent's replies from each failure to the next success")
  })
})

describe('HarnessGapsPage: every value says what it is', () => {
  test('a gap with no token count says which figure is not measured', () => {
    const root = renderAt('#harness/gaps?sample=1')
    const tokens = all(root, (n) => (n.attributes.class ?? '').split(' ').includes('tm-gaps-tokens')).map((n) => n.textContent)
    expect(tokens.length).toBeGreaterThan(0)
    for (const t of tokens) expect(t).toMatch(/tokens spent on these failures|Tokens spent on these failures: not measured yet/)
    expect(tokens).not.toContain('Not measured yet')
  })
  test('the table names the runs column plainly and fills a gap never run again', () => {
    const root = renderAt('#harness/gaps?sample=1')
    const heads = all(root, (n) => n.nodeName === 'th').map((n) => n.textContent)
    expect(heads).not.toContain('Runs again')
    expect(heads).toContain('Runs with the part added')
    const lastCells = all(root, (n) => n.nodeName === 'tr').map((tr) => tr.children.filter((c) => c.nodeName === 'td')).filter((tds) => tds.length > 0).map((tds) => tds[tds.length - 1]!.textContent)
    for (const c of lastCells) expect(c).not.toBe('')
  })
  test('the next link goes to the fix options that exist, on Causes, not the Fixes page that is not built yet', () => {
    const root = renderAt('#harness/gaps?sample=1')
    expect(root.textContent).toContain('Which fixes fit these?')
    expect(root.textContent).not.toContain('Which fixes came from these?')
    const hrefs = all(root, (n) => n.nodeName === 'a').map((a) => a.attributes.href ?? '')
    expect(hrefs.some((h) => h.startsWith('#problems/causes'))).toBe(true)
  })
})
