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

describe('Harness · Fixes', () => {
  test('defaults to the proven fix with the largest unseen gain and states it in numbers', () => {
    const root = renderAt('#harness/fixes?sample=1')
    const h = byClass(root, 'tm-answer-h')[0].textContent
    expect(h).toContain('Safe edit tool')
    expect(h).toContain('went from 31% to 47%')
    expect(h).toContain('inside the predicted range')
    expect(byClass(root, 'tm-answer-q')[0].textContent).toBe('Did this lesson earn its place?')
  })

  test('code sits in the terminal panel and the undo command is copyable', () => {
    const root = renderAt('#harness/fixes?sample=1')
    const term = byClass(root, 'tm-term')
    expect(term.length).toBe(1)
    expect(byClass(term[0], 'tm-term-title')[0].textContent).toBe('.tracemill/fixes/safe-edit.ts')
    expect(byClass(root, 'tm-cmd-code')[0].textContent).toBe('npx tracemill@beta harness remove safe-edit')
  })

  test('a removed fix says when and why, and has nothing to undo', () => {
    const root = renderAt('#harness/fixes/read-first?sample=1')
    const h = byClass(root, 'tm-answer-h')[0].textContent
    expect(h).toContain('was removed in round 6')
    expect(root.textContent).toContain('Not installed, so there is nothing to undo.')
    expect(byClass(root, 'tm-cmd-code').length).toBe(0)
  })

  test('story rows come in the fixed order', () => {
    const root = renderAt('#harness/fixes?sample=1')
    const names = byClass(root, 'tm-fixstory-name').map((n) => n.textContent)
    expect(names).toEqual(['seen', 'understood', 'built', 'proven', 'enforced'])
    const removed = renderAt('#harness/fixes/read-first?sample=1')
    expect(byClass(removed, 'tm-fixstory-name').map((n) => n.textContent)).toEqual(['seen', 'understood', 'built', 'proven', 'enforced', 'removed'])
  })

  test('the rail lists every fix in the order added, linking to its route', () => {
    const root = renderAt('#harness/fixes?sample=1')
    const items = byClass(root, 'tm-fixes-item')
    expect(items.length).toBe(HarnessSample.data().fixes.length)
    expect(items[0].attributes.href).toBe('#harness/fixes/tests-hint?sample=1')
    expect(items.filter((i) => hasClass(i, 'selected')).length).toBe(1)
  })

  test('hostile text is rendered as text, never as markup', () => {
    const data = HarnessSample.data()
    data.fixes[2] = { ...data.fixes[2], title: '<img src=x onerror=alert(1)>', code: '<script>alert(1)</script>' }
    const root = renderAt('#harness/fixes/safe-edit', { harness: data } as Partial<ReportData>)
    expect(byClass(root, 'tm-answer-h')[0].textContent).toContain('<img src=x onerror=alert(1)>')
    expect(all(root, (n) => ['img', 'script'].includes(n.nodeName.toLowerCase())).length).toBe(0)
  })

  test('without data it shows the empty state', () => {
    const root = renderAt('#harness/fixes')
    expect(byClass(root, 'tm-empty-state').length).toBe(1)
    const data = { ...HarnessSample.data(), fixes: [] }
    const none = renderAt('#harness/fixes', { harness: data } as Partial<ReportData>)
    expect(none.textContent).toContain('Coming soon: this page will list each fix made from a repeated mistake, and how it tested. See Gaps for now.')
    expect(none.textContent).toMatch(/npx tracemill@beta gaps \S+/)
    expect(none.textContent).not.toContain('This version does not do that yet')
    expect(none.textContent.split('Coming soon').length).toBe(2)
    // each command sits in the copy box the other pages use, not inline in the sentence
    const codes = byClass(none, 'tm-cmd-code').map((c) => c.textContent)
    expect(codes.some((c) => /^npx tracemill@beta gaps \S+$/.test(c))).toBe(true)
    expect(codes.some((c) => /^npx tracemill@beta guards \S+$/.test(c))).toBe(true)
    expect(byClass(none, 'tm-cmd-copy').length).toBe(2)
    for (const p of byClass(none, 'tm-empty-body')) expect(p.textContent).not.toContain('npx tracemill')
  })
})
