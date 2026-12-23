import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import type { ProcessEvent } from '../../../hooks/process/event'
import { DemoData } from '../../demo/demo-data'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { OverviewCallField } from './overview-call-field'
import { ToolCalls } from '../facts/tool-calls'
import type { PageContext } from './page-registry'

const g = globalThis as { document?: unknown; matchMedia?: unknown }
let saved: [unknown, unknown]
beforeEach(() => {
  saved = [g.document, g.matchMedia]
  g.document = new FakeDocument([])
  g.matchMedia = () => ({ matches: true })
})
afterEach(() => {
  ;[g.document, g.matchMedia] = saved
})

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))

const demo = DemoData.build()
function ctx(events: ProcessEvent[] = demo.events, navigated: string[] = []): PageContext {
  return { data: makeReportFixture({ events }), events, route: { tab: 'overview', section: 'main' }, state: {} as PageContext['state'], navigate: (h) => { navigated.push(h) }, rerender: () => {} }
}

describe('OverviewCallField', () => {
  // a call is a tool call or a call stopped before it ran (ToolCalls), the same count as the facts
  test('model: one dot per call, in run order, counted by result', () => {
    const m = OverviewCallField.model(demo.events)
    const calls = ToolCalls.of(demo.events)
    expect(m.total).toBe(calls.length)
    expect(m.passed + m.failed + m.none).toBe(m.total)
    expect(m.failed).toBe(calls.filter((e) => e.outcome.status === 'fail').length)
    for (let i = 1; i < m.calls.length; i++) expect(m.calls[i].ts).toBeGreaterThanOrEqual(m.calls[i - 1].ts)
  })

  test('one dot per call, coloured by result, with the counts in the legend', () => {
    const root = OverviewCallField.render(ctx()) as unknown as FakeNode
    const m = OverviewCallField.model(demo.events)
    expect(cls(root, 'tm-ocf-dot')).toHaveLength(m.calls.length)
    expect(cls(root, 'tm-ocf-dot').filter((d) => d.attributes.class.split(' ').includes('fail'))).toHaveLength(m.failed)
    expect(root.textContent).toContain(`failed ${m.failed}`)
    expect(root.textContent).toContain(`passed ${m.passed}`)
  })

  test('"no result" is in the legend only when some call has no result', () => {
    const root = OverviewCallField.render(ctx()) as unknown as FakeNode
    expect(OverviewCallField.model(demo.events).none).toBe(0)
    expect(cls(root, 'tm-ocf-key')).toHaveLength(2)
    expect(root.textContent).not.toContain('no result 0')
  })

  test('the callout opens on a failed call with test counts, and says which of the failures it is', () => {
    const root = OverviewCallField.render(ctx()) as unknown as FakeNode
    const callout = cls(root, 'tm-ocf-callout')[0]
    expect(callout.textContent).toContain('failed: 4 of 7 tests')
    expect(callout.textContent).toMatch(/1 of \d+ failed calls/)
  })

  test('hovering a dot shows that call; clicking it opens the step', () => {
    const nav: string[] = []
    const root = OverviewCallField.render(ctx(demo.events, nav)) as unknown as FakeNode
    const ok = cls(root, 'tm-ocf-dot').find((d) => d.attributes.class.includes('ok'))!
    ok.dispatch('mouseenter')
    expect(cls(root, 'tm-ocf-callout')[0].textContent).toContain('passed')
    ok.dispatch('click')
    expect(nav[0]).toMatch(/^#work\/event\//)
  })

  test('no tool calls: nothing is drawn', () => {
    const root = OverviewCallField.render(ctx([])) as unknown as FakeNode
    expect(cls(root, 'tm-ocf-dot')).toHaveLength(0)
  })

  test('long runs show the latest calls and say so', () => {
    const base = demo.events.find((e) => e.event_type === 'tool_call')!
    const many = Array.from({ length: OverviewCallField.MAX + 20 }, (_, i) => ({ ...base, id: `c${i}`, ts: base.ts + i }))
    const root = OverviewCallField.render(ctx(many)) as unknown as FakeNode
    expect(cls(root, 'tm-ocf-dot')).toHaveLength(OverviewCallField.MAX)
    expect(root.textContent).toContain(`latest ${OverviewCallField.MAX} of ${OverviewCallField.MAX + 20}`)
  })
})
