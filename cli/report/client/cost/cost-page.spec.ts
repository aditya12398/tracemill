import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../../hooks/process/event'
import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { Format } from '../../../viewer/client/format'
import { DefaultPages } from '../default-pages'
import { ReportRouter } from '../report-router'
import { ReportShell } from '../report-shell'
import { RouteRedirects } from '../route-redirects'
import { CostFixture, type CostTaskSpec } from './cost-fixture'
import { CostFlows } from './cost-flows'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const hasClass = (n: FakeNode, cls: string): boolean => (n.attributes.class ?? '').split(/\s+/).includes(cls)
const byClass = (root: FakeNode, cls: string): FakeNode[] => all(root, (n) => hasClass(n, cls))
const node = (root: FakeNode, key: string): FakeNode => all(root, (n) => n.attributes['data-node'] === key)[0]!
const nums = (root: FakeNode): string[] => byClass(root, 'tm-stat').map((s) => byClass(s, 'tm-num')[0]!.textContent)
const share = (root: FakeNode, key: string): string => byClass(node(root, key), 'tm-sk-share')[0]!.textContent

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
  return root
}

const withEvents = (events: ProcessEvent[], hash = '#work/cost'): FakeNode => renderAt(hash, { events })

/** six tasks; "write down why we use cents" holds most of the unfinished tokens */
const TASKS: CostTaskSpec[] = [
  { id: 'a', name: 'add the cart page', stages: { Build: 4000, Test: 1000 }, finished: true, failing: false },
  { id: 'b', name: 'fix the totals', stages: { Build: 1000, Fix: 1500 }, finished: true, failing: true },
  { id: 'c', name: 'write down why we use cents', stages: { Test: 900 }, finished: false, failing: true },
  { id: 'd', name: 'rename a field', stages: { Test: 100 }, finished: false, failing: false },
  { id: 'e', name: 'add a coupon', stages: { Build: 1200 }, finished: true, failing: false },
  { id: 'f', name: 'tidy styles', stages: { Fix: 300 }, finished: true, failing: false },
]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  const store = new Map<string, string>()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('Work › Cost', () => {
  test('tokens view: the numbers row reads the total in words, the top third, per finished task and the median', () => {
    const root = withEvents(CostFixture.events(TASKS))
    // 10 thousand output tokens; a (5,000) alone reaches a third
    expect(nums(root)).toEqual(['10 thousand', '50%', '2,500', '1,050'])
    expect(root.textContent).toContain('of them used by 1 of the 6 tasks')
    expect(root.textContent).toContain('tokens per finished task; lost tokens not measured')
    expect(root.textContent).toContain('tokens in the middle task (the median)')
    expect(root.textContent).toContain('The agent was')
    expect(root.textContent).toContain('In tasks where')
    expect(root.textContent).toContain('Which ended')
  })

  test('picking "not finished" makes the numbers equal that node\'s total and task count', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    const picked = renderedAfterPick(root)
    expect(nums(picked)[0]).toBe('1,000')
    expect(nums(picked)[1]).toBe('10%')
    expect(nums(picked)[2]).toBe('2 of 6')
    expect(picked.textContent).toContain('output tokens in unfinished tasks')
    expect(picked.textContent).toContain('Where do my tokens go, in tasks that were not finished?')
    expect(share(picked, '2:not')).toBe('100%')
    expect(node(picked, '2:not').attributes['aria-pressed']).toBe('true')
    expect(picked.textContent).toContain('Showing only: not finished')
    // a second click undoes
    node(picked, '2:not').dispatch('click')
    expect(nums(renderedAfterPick(picked))[0]).toBe('10 thousand')
  })

  test('picks in two columns keep the intersection', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '1:loop').dispatch('click')
    node(renderedAfterPick(root), '2:not').dispatch('click')
    const picked = renderedAfterPick(root)
    // only c is both: a step kept failing and not finished
    expect(nums(picked)[0]).toBe('900')
    expect(nums(picked)[2]).toBe('1 of 6')
    expect(share(picked, '0:Test')).toBe('100%')
    // Show all undoes both
    all(picked, (n) => n.attributes['data-control'] === 'cost-show-all')[0]!.dispatch('click')
    expect(nums(renderedAfterPick(picked))[0]).toBe('10 thousand')
  })

  test('one pick per column: a second name in the same column replaces the first', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    node(renderedAfterPick(root), '2:fin').dispatch('click')
    const picked = renderedAfterPick(root)
    expect(nums(picked)[0]).toBe('9,000')
    expect(node(picked, '2:not').attributes['aria-pressed']).toBe('false')
  })

  test('a node with no flow reads "none"', () => {
    const root = withEvents(CostFixture.events(TASKS))
    node(root, '2:not').dispatch('click')
    const picked = renderedAfterPick(root)
    // no unfinished task wrote tokens while fixing or building
    expect(share(picked, '0:Fix')).toBe('none')
    expect(share(picked, '2:fin')).toBe('none')
    expect(node(picked, '2:fin').textContent).toContain('no tokens here')
  })

  test('the note names one task only when it holds over half of not finished', () => {
    const over = withEvents(CostFixture.events(TASKS))
    const note = byClass(over, 'tm-cost-note')[0]!.textContent
    expect(note).toContain('One task, “write down why we use cents”, is 90% of the tokens in unfinished tasks.')
    expect(note).toContain('Not finished does not mean wasted.')

    const even = TASKS.map((t) => (t.id === 'd' ? { ...t, stages: { Test: 900 } } : t))
    const evenNote = byClass(withEvents(CostFixture.events(even)), 'tm-cost-note')[0]!.textContent
    expect(evenNote).not.toContain('One task')
    expect(evenNote).toContain('Not finished does not mean wasted.')
  })

  test('a 300M-token project reads its total in words, with no long figure to overflow', () => {
    const big = TASKS.map((t) => ({ ...t, stages: Object.fromEntries(Object.entries(t.stages).map(([s, v]) => [s, v * 30_000])) }))
    const root = withEvents(CostFixture.events(big))
    expect(nums(root)[0]).toBe('300 million')
    for (const n of byClass(root, 'tm-num')) expect(n.textContent.length).toBeLessThanOrEqual(14)
    for (const n of byClass(root, 'tm-sk-meta')) expect(n.textContent).not.toMatch(/\d{7}/)
    expect(root.textContent).not.toContain('NaN')
  })

  test('the text table lists one row per flow', () => {
    const events = CostFixture.events(TASKS)
    const root = withEvents(events)
    const set = CostFlows.tokens(events, makeReportFixture().config)
    const bands = new Set<string>()
    for (const r of set.records) {
      bands.add(`0|${r.path[0]}|${r.path[1]}`)
      bands.add(`1|${r.path[1]}|${r.path[2]}`)
    }
    const table = byClass(root, 'tm-cost-table')[0]!
    const rows = all(table, (n) => n.nodeName === 'tr' && n.parentNode?.nodeName === 'tbody')
    expect(rows.length).toBe(bands.size)
  })

  test('nodes are buttons and the failing and not-finished nodes link to Work › Tasks filtered', () => {
    const root = withEvents(CostFixture.events(TASKS))
    expect(node(root, '1:loop').nodeName).toBe('button')
    const links = all(root, (n) => hasClass(n, 'tm-sk-see')).map((a) => a.attributes.href)
    expect(links.length).toBe(2)
    for (const href of links) expect(href.startsWith('#work/tasks?ids=')).toBe(true)
  })

  test('#compare/cost redirects to #work/cost, query kept', () => {
    expect(RouteRedirects.apply(ReportRouter.parse('#compare/cost?view=time'))).toEqual({ tab: 'work', section: 'cost', query: { view: 'time' } })
  })

  test('the whole app at #work/cost?view=time renders with the real router', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/cost?view=time')
    const active = byClass(root, 'tm-section-link').filter((a) => a.attributes['aria-current'] === 'page').map((a) => a.textContent)
    expect(active).toEqual(['Cost'])
    expect(byClass(root, 'tm-section-link').map((a) => a.textContent)).toEqual(['Flow', 'Tasks', 'Paths', 'Helpers', 'Cost'])
    const time = all(root, (n) => n.attributes['data-control'] === 'cost-view:time')[0]!
    expect(time.attributes['aria-current']).toBe('true')
    expect(byClass(root, 'tm-answer-h')[0]!.textContent).toContain('active time')
    const active0 = CostFlows.time(data.events, data.config).total
    expect(nums(root)[0]).toBe(Format.duration(active0))
    expect(root.textContent).toContain('The time went on')
    expect(root.textContent).toContain('with you')
  })

  test('Compare keeps only Before and after', () => {
    const root = renderAt('#compare/runs')
    expect(byClass(root, 'tm-section-link').map((a) => a.textContent)).toEqual(['Before and after'])
  })
})

/** the page re-renders inside its host on a pick; the root stays the same node */
function renderedAfterPick(root: FakeNode): FakeNode {
  return root
}
