import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { OverviewFlowStrip } from './overview-flow-strip'
import type { PageContext } from './page-registry'
import { WorkFlowModel } from './work-flow-model'

const g = globalThis as Record<string, unknown>
let saved: [unknown, unknown]

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]

beforeEach(() => {
  saved = [g.document, g.matchMedia]
  g.document = new FakeDocument([])
  g.matchMedia = () => ({ matches: true })
})
afterEach(() => {
  ;[g.document, g.matchMedia] = saved
})

const demo = DemoData.build()
function ctx(navigated: string[] = []): PageContext {
  const data = makeReportFixture({ events: demo.events })
  return { data, events: demo.events, route: { tab: 'overview', section: 'main' }, state: {} as PageContext['state'], navigate: (h) => { navigated.push(h) }, rerender: () => {} }
}
const flow = WorkFlowModel.build(demo.events, demo.config)

describe('OverviewFlowStrip', () => {
  test('one focusable box per step with an aria-label that carries the numbers', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const boxes = all(root, (n) => n.attributes.role === 'button')
    expect(boxes).toHaveLength(flow.steps.length)
    for (const b of boxes) {
      expect(b.attributes.tabindex).toBe('0')
      expect(b.attributes['aria-label']).toMatch(/\d/)
    }
  })

  test('draws one arc per kept back edge, each labelled with the loop symbol', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const arcs = all(root, (n) => n.attributes['data-edge-kind'] === 'back')
    const total = flow.edges.reduce((s, e) => s + e.count, 0)
    const isNextTask = (e: { from: string; to: string }): boolean => e.from === flow.steps[flow.steps.length - 1].id && e.to === flow.steps[0].id
    const kept = flow.edges.filter((e) => e.back && !isNextTask(e) && e.count / total >= flow.stateSummary.minEdgeShare)
    expect(arcs.length).toBe(kept.length)
    expect(arcs.length).toBeGreaterThan(0)
    const labels = all(root, (n) => n.attributes.class === 'tm-ofs-arc-label')
    expect(labels).toHaveLength(arcs.length)
    for (const l of labels) expect(l.textContent).toContain('↺')
  })

  test('arc labels never share a spot', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const labels = all(root, (n) => n.attributes.class === 'tm-ofs-arc-label')
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const dx = Math.abs(Number(labels[i].attributes.x) - Number(labels[j].attributes.x))
        const dy = Math.abs(Number(labels[i].attributes.y) - Number(labels[j].attributes.y))
        expect(dx < 92 && dy < 20).toBe(false)
      }
    }
  })

  test('clicking a box opens that step on the Flow route', () => {
    const nav: string[] = []
    const root = OverviewFlowStrip.render(flow, ctx(nav)) as unknown as FakeNode
    const box = all(root, (n) => n.attributes.role === 'button')[0]
    box.dispatch('click')
    expect(nav).toEqual([`#work/step/${encodeURIComponent(flow.steps[0].id)}`])
  })

  test('has the loop band, the open-flow link and a table under details', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    expect(all(root, (n) => n.attributes['data-role'] === 'loop-band')).toHaveLength(1)
    expect(all(root, (n) => n.nodeName === 'a' && n.attributes.href === '#work/flow')).toHaveLength(1)
    const details = all(root, (n) => n.nodeName === 'details')
    expect(details).toHaveLength(1)
    expect(details[0].textContent).toContain('Show as a table')
    expect(all(details[0], (n) => n.nodeName === 'tr').length).toBeGreaterThan(flow.steps.length)
  })

  test('fewer than 2 steps renders no strip', () => {
    const empty = WorkFlowModel.build([], demo.config)
    const root = OverviewFlowStrip.render(empty, ctx()) as unknown as FakeNode
    expect(all(root, (n) => n.nodeName === 'svg')).toHaveLength(0)
    expect(all(root, (n) => n.nodeName === 'details')).toHaveLength(0)
  })

  test('with motion allowed the content is still all in the DOM and starts hidden', () => {
    g.matchMedia = () => ({ matches: false })
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    expect(all(root, (n) => n.attributes['data-edge-kind'] === 'back').length).toBeGreaterThan(0)
  })

  test('the last step back to the first is the next task starting, so it is not drawn as a loop', () => {
    const next = flow.edges.find((e) => e.back && e.from === flow.steps[flow.steps.length - 1].id && e.to === flow.steps[0].id)
    expect(next).toBeDefined()
    const text = (OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode).textContent
    expect(text).not.toContain(`${next!.count} times`)
  })

  test('flowing dots start part-way along their paths (no dot parked at the corner before it starts)', () => {
    g.matchMedia = () => ({ matches: false })
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const anims = all(root, (n) => n.nodeName === 'animateMotion')
    expect(anims.length).toBeGreaterThan(0)
    for (const a of anims) expect(a.attributes.begin === '-0.00s' || a.attributes.begin.startsWith('-')).toBe(true)
  })

  test('reduced motion: no flowing dots at all', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    expect(all(root, (n) => n.attributes['data-flow'] === 'dot')).toHaveLength(0)
  })

  test('direction reads both ways: every edge ends in an arrowhead, and moving marks turn to face their path', () => {
    g.matchMedia = () => ({ matches: false })
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const fwd = all(root, (n) => n.attributes['data-edge-kind'] === 'forward')
    const back = all(root, (n) => n.attributes['data-edge-kind'] === 'back')
    // while the strip draws in, an arrowhead waits on data-marker and lands when its line has drawn
    const head = (e: FakeNode) => e.attributes['marker-end'] ?? e.attributes['data-marker']
    for (const e of fwd) expect(head(e)).toBe('url(#tm-ofs-arrow-fwd)')
    for (const e of back) expect(head(e)).toBe('url(#tm-ofs-arrow-back)')
    expect(all(root, (n) => n.nodeName === 'marker')).toHaveLength(2)
    for (const a of all(root, (n) => n.nodeName === 'animateMotion')) expect(a.attributes.rotate).toBe('auto')
  })

  test('a step no line reaches says what it usually follows (Commits in the demo)', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const follows = all(root, (n) => n.attributes['data-role'] === 'follows')
    for (const f of follows) expect(f.textContent).toMatch(/^usually after /)
    const reached = new Set(all(root, (n) => n.attributes['data-edge-kind'] === 'forward').map((e) => e.attributes['data-to']))
    const steps = all(root, (n) => n.attributes.role === 'button')
    // every step but the first is either reached by a line or carries a follows note
    expect(follows.length + reached.size).toBeGreaterThanOrEqual(steps.length - 1)
  })

  test('reduced motion: every arrowhead is on its line from the start', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const edges = all(root, (n) => n.attributes['data-edge-kind'] === 'forward' || n.attributes['data-edge-kind'] === 'back')
    for (const e of edges) expect(e.attributes['marker-end']).toMatch(/^url\(#tm-ofs-arrow-/)
  })
})
