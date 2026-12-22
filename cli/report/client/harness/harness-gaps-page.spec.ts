import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { ReportData } from '../../report-data'
import { DefaultPages } from '../default-pages'
import { ReportShell } from '../report-shell'
import { HarnessSample } from './harness-sample'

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
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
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
    expect(observed.textContent).toContain('seen in 11')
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
    expect(byClass(observed, 'tm-gaps-detail')[0].textContent).toContain('Not measured yet')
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
})
