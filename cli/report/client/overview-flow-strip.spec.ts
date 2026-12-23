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

  test('draws one arc per kept back edge, each labelled with its times', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const arcs = all(root, (n) => n.attributes['data-edge-kind'] === 'back')
    const total = flow.edges.reduce((s, e) => s + e.count, 0)
    const isNextTask = (e: { from: string; to: string }): boolean => e.from === flow.steps[flow.steps.length - 1].id && e.to === flow.steps[0].id
    const kept = flow.edges.filter((e) => e.back && !isNextTask(e) && e.count / total >= flow.stateSummary.minEdgeShare)
    expect(arcs.length).toBe(kept.length)
    expect(arcs.length).toBeGreaterThan(0)
    const labels = all(root, (n) => n.attributes.class === 'tm-ofs-arc-label')
    expect(labels).toHaveLength(arcs.length)
    for (const l of labels) expect(l.textContent).toMatch(/^\d+ times?$/)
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

  // the shape of a real project: two returns to different steps from one, a third from the right, a loop step with no line into it
  const crowded = ((): typeof flow => {
    const ids = ['You ask', 'Reads code', 'Plans', 'Edits code', 'Runs tests', 'Fixes', 'Commits']
    const steps = ids.map((id) => ({ ...flow.steps[0]!, id, label: id, count: 100, avgMs: id === 'Fixes' ? 0 : 3000, totalMs: id === 'Fixes' ? 0 : 300_000, failed: 0 }))
    const edge = (from: string, to: string, count: number, back: boolean) => ({ ...flow.edges[0]!, from, to, count, back })
    const edges = [
      edge('You ask', 'Reads code', 60, false), edge('Reads code', 'Plans', 20, false), edge('Plans', 'Edits code', 20, false), edge('Edits code', 'Runs tests', 60, false),
      edge('Edits code', 'Fixes', 50, false), edge('Edits code', 'Commits', 50, false),
      edge('Edits code', 'You ask', 72, true), edge('Edits code', 'Reads code', 212, true), edge('Commits', 'Edits code', 107, true),
    ]
    return { ...flow, steps, edges, loopBand: { ...flow.loopBand!, from: 'Edits code', to: 'Fixes' } }
  })()

  test('no arc runs through an arc label', () => {
    for (const data of [flow, crowded]) {
      const root = OverviewFlowStrip.render(data, ctx()) as unknown as FakeNode
      const arcs = all(root, (n) => n.attributes['data-edge-kind'] === 'back' || n.attributes['data-edge-kind'] === 'skip')
      const labels = all(root, (n) => n.attributes.class === 'tm-ofs-arc-label')
      expect(labels.length).toBe(arcs.filter((a) => a.attributes['data-edge-kind'] === 'back').length)
      for (const l of labels) {
        const half = (l.textContent.length * 7.3) / 2
        const [x, y] = [Number(l.attributes.x), Number(l.attributes.y)]
        for (const a of arcs) {
          const [sx, sy, ax, ay, bx, by, ex, ey] = (a.attributes.d.match(/-?[\d.]+/g) ?? []).map(Number) as [number, number, number, number, number, number, number, number]
          for (let i = 0; i <= 400; i++) {
            const t = i / 400
            const at = (p: number, q: number, r: number, s: number): number => (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * q + 3 * (1 - t) * t * t * r + t ** 3 * s
            const [px, py] = [at(sx, ax, bx, ex), at(sy, ay, by, ey)]
            expect(Math.abs(px - x) < half && py > y - 10 && py < y + 2).toBe(false)
          }
        }
      }
    }
  })

  test('nothing but the step, its count and its time is written under a dot, as on the board', () => {
    for (const d of [crowded, flow]) {
      const root = OverviewFlowStrip.render(d, ctx()) as unknown as FakeNode
      expect(all(root, (n) => ['loop-band', 'follows', 'why-red'].includes(n.attributes['data-role'] ?? ''))).toHaveLength(0)
      for (const node of all(root, (n) => n.attributes.role === 'button')) expect(all(node, (n) => n.nodeName === 'text')).toHaveLength(2)
    }
  })

  test('a step that no neighbour leads to gets a forward curve from the step it usually follows, so it never floats', () => {
    const demo = DemoData.build()
    const data = WorkFlowModel.build(demo.events, demo.config)
    const root = OverviewFlowStrip.render(data, ctx()) as unknown as FakeNode
    const into = all(root, (n) => n.attributes['data-to'] === 'Commits' && (n.attributes['data-edge-kind'] === 'forward' || n.attributes['data-edge-kind'] === 'skip'))
    expect(into.map((n) => n.attributes['data-from'])).toEqual(['Runs tests'])
    // a forward curve is not a go-back: it uses the forward arrow and is not counted among go-backs
    // a skip is thin and grey with its own arrow, never louder than a red go-back
    expect(into[0]!.attributes['marker-end']).toContain('skip')
    expect(into[0]!.attributes.class).toBe('tm-ofs-skip')
    const backs = all(root, (n) => n.attributes?.['data-edge-kind'] === 'back')
    for (const b of backs) expect(Number(into[0]!.attributes['stroke-width'])).toBeLessThanOrEqual(Number(b.attributes['stroke-width']))
    expect((OverviewFlowStrip.detail(data, ctx()) as unknown as FakeNode).textContent).toContain('The thin grey curve goes forward: Runs tests to Commits')
  })

  test('a step with no recorded time shows no time, never 0ms', () => {
    const root = OverviewFlowStrip.render(crowded, ctx()) as unknown as FakeNode
    expect(root.textContent).not.toContain('0ms')
    const fixes = all(root, (n) => n.attributes['data-step-id'] === 'Fixes')[0]!
    expect(fixes.attributes['aria-label']).toContain('time not recorded')
    expect((OverviewFlowStrip.detail(crowded, ctx()) as unknown as FakeNode).textContent).toContain('not recorded')
  })

  test('clicking a box opens that step on the Flow route', () => {
    const nav: string[] = []
    const root = OverviewFlowStrip.render(flow, ctx(nav)) as unknown as FakeNode
    const box = all(root, (n) => n.attributes.role === 'button')[0]
    box.dispatch('click')
    expect(nav).toEqual([`#work/step/${encodeURIComponent(flow.steps[0].id)}`])
  })

  test('the loop name, the open-flow link and the table are in the detail, for the side panel', () => {
    const root = OverviewFlowStrip.detail(flow, ctx()) as unknown as FakeNode
    expect(root.textContent).toContain(flow.loopBand!.label)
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
    // forward, back, and the grey skip arrow
    expect(all(root, (n) => n.nodeName === 'marker')).toHaveLength(3)
    for (const a of all(root, (n) => n.nodeName === 'animateMotion')) expect(a.attributes.rotate).toBe('auto')
  })

  test('hovering a dot says why it is red and what it usually follows', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const tip = all(root, (n) => (n.attributes.class ?? '').includes('tm-ofs-tip'))[0]!
    for (const step of flow.steps) {
      all(root, (n) => n.attributes['data-step-id'] === step.id)[0]!.dispatch('mouseenter')
      if (WorkFlowModel.isProblem(step)) expect(tip.textContent).toMatch(/Red: .*(failed|went back|large share)/)
      const from = WorkFlowModel.usuallyAfter(flow).get(step.id)
      if (from !== undefined) expect(tip.textContent).toContain(`usually after ${from}`)
    }
  })

  test('reduced motion: every arrowhead is on its line from the start', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const edges = all(root, (n) => n.attributes['data-edge-kind'] === 'forward' || n.attributes['data-edge-kind'] === 'back')
    for (const e of edges) expect(e.attributes['marker-end']).toMatch(/^url\(#tm-ofs-arrow-/)
  })

  test('a step is red on Overview exactly when it is red on Work: it failed, went back, or takes a large share', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    for (const step of flow.steps) {
      const node = all(root, (n) => n.attributes['data-step-id'] === step.id)[0]!
      expect([step.id, (node.attributes.class ?? '').split(' ').includes('loop')]).toEqual([step.id, WorkFlowModel.isProblem(step)])
    }
  })

  test('the red go-back says on hover what it counts', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    // on the number itself, not only on the line: one group holds both and the title
    for (const label of all(root, (n) => n.attributes.class === 'tm-ofs-arc-label')) {
      const group = all(root, (n) => n.children.includes(label))[0]!
      expect(group.nodeName).toBe('g')
      expect(group.children.map((c) => c.nodeName)).toEqual(['title', 'path', 'text'])
    }
    const titled = all(root, (n) => n.nodeName === 'g' && n.children.some((c) => c.nodeName === 'title' && c.textContent === 'How often the agent went back from fixing to testing.'))
    expect(titled).toHaveLength(1)
  })

  test('without motion, chevrons on each forward line say which way it goes', () => {
    const root = OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode
    const lines = all(root, (n) => n.attributes['data-edge-kind'] === 'forward')
    const marks = all(root, (n) => n.attributes['data-role'] === 'chevron')
    expect(marks).toHaveLength(lines.reduce((n, l) => n + (Number(l.attributes['stroke-width']) > 3 ? 3 : 1), 0))
    g.matchMedia = () => ({ matches: false })
    // moving marks say it instead
    expect(all(OverviewFlowStrip.render(flow, ctx()) as unknown as FakeNode, (n) => n.attributes['data-role'] === 'chevron')).toHaveLength(0)
  })
})
