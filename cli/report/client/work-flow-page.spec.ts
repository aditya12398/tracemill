import { WorkFlowModel } from './work-flow-model'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'
import { WorkFlowPage } from './work-flow-page'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]

const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

function makeRegistry(): DefaultPages {
  return DefaultPages.create()
    .register('work', 'flow', WorkFlowPage.render)
    .register('work', 'step', WorkFlowPage.render)
}

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, makeRegistry())
  return root
}

function renderLoops(): FakeNode {
  const root = renderAt('#work/flow')
  all(root, (n) => n.attributes['data-flow-mode'] === 'loops')[0].dispatch('click')
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  store = new Map()
  const doc = new FakeDocument(['app'])
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  g.location = { hash: '#work/flow' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('WorkFlowPage', () => {
  test('renders full report shell at #work/flow with With go-backs default and no state-space wording', () => {
    const root = renderAt('#work/flow')
    const text = root.textContent

    expect(text).toContain('Main path')
    expect(text).toContain('With go-backs')
    expect(text).toContain('Full state graph ›')
    expect(text).toContain('What this diagram says')
    expect(text).toContain('Work flows from the top down.')
    expect(text).toContain('About the full state graph')
    expect(text).toContain('Open the full state graph ›')
    expect(text.toLowerCase()).not.toContain('state-space')

    expect(all(root, (n) => n.attributes['data-edge-kind'] === 'back').length).toBeGreaterThan(0)
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] !== undefined).length).toBeGreaterThanOrEqual(5)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders full report shell directly at #work/step/Runs%20tests with drawer open', () => {
    const root = renderAt('#work/step/Runs%20tests')
    expect(root.textContent).toContain('Runs tests')
    expect(root.textContent).toContain('Events')
    expect(root.textContent).toContain('Average time')
    expect(root.textContent).toContain('Tokens out')
    expect(root.textContent).toContain('Failed or repeated')
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'step-detail-drawer').length).toBe(1)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('switches to Main path hiding back-arrows, opens step on box click, and closes on background click', () => {
    const root = renderAt('#work/flow')

    const mainBtn = all(root, (n) => n.attributes['data-flow-mode'] === 'main')[0]
    mainBtn.dispatch('click')
    expect(all(root, (n) => n.attributes['data-edge-kind'] === 'back').length).toBe(0)
    expect(all(root, (n) => n.attributes['data-role'] === 'loop-band').length).toBe(0)

    const loopsBtn = all(root, (n) => n.attributes['data-flow-mode'] === 'loops')[0]
    loopsBtn.dispatch('click')
    expect(all(root, (n) => n.attributes['data-edge-kind'] === 'back').length).toBeGreaterThan(0)

    const stepNode = all(root, (n) => n.attributes['data-step-id'] === 'Runs tests')[0]
    stepNode.dispatch('click')
    expect((g.location as { hash: string }).hash).toBe('#work/step/Runs%20tests')
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'step-detail-drawer').length).toBe(1)

    const bg = all(root, (n) => n.attributes['data-role'] === 'flow-bg')[0]
    bg.dispatch('click')
    expect((g.location as { hash: string }).hash).toBe('#work/flow')
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'step-detail-drawer').length).toBe(0)
  })

  test('shows state-space wording ONLY after Full state graph › is toggled', () => {
    const root = renderAt('#work/flow')
    expect(root.textContent.toLowerCase()).not.toContain('state-space')

    const fullBtn = all(root, (n) => n.attributes['data-flow-mode'] === 'full')[0]
    fullBtn.dispatch('click')
    expect(root.textContent.toLowerCase()).toContain('state-space')
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'full-state-graph').length).toBe(1)

    const backBtn = all(root, (n) => n.attributes['data-flow-mode'] === 'loops')[0]
    backBtn.dispatch('click')
    expect(root.textContent.toLowerCase()).not.toContain('state-space')
  })

  test('handles unknown step id with calm notice and summary sidebar', () => {
    const root = renderAt('#work/step/nonexistent')
    expect(root.textContent).toContain('Step not found in the selected sessions.')
    expect(root.textContent).toContain('What this diagram says')
  })

  test('handles 500-node synthetic dataset in Full state graph without throwing', () => {
    const base = makeReportFixture()
    const many = Array.from({ length: 500 }, (_, i) => ({
      ...base.events[0],
      id: `big-${i}`,
      ts: 1_700_000_000_000 + i * 1000,
      raw_tool: `Tool${i}`,
      stage: `Stage${i % 25}`,
    }))
    const root = renderAt('#work/flow', makeReportFixture({ events: many }))
    const fullBtn = all(root, (n) => n.attributes['data-flow-mode'] === 'full')[0]
    expect(() => fullBtn.dispatch('click')).not.toThrow()
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'full-state-graph').length).toBe(1)
  })

  test('keeps hostile HTML literal with zero injected script or img elements', () => {
    const hostile = '<img src=x onerror=alert(1)><script>alert(1)</script>'
    const base = makeReportFixture()
    const poisoned = base.events.map((e, i) =>
      i === 0 ? { ...e, intent: hostile, command_head: hostile } : e,
    )
    const root = renderAt('#work/step/You%20ask', makeReportFixture({ events: poisoned }))
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
  })

  test('loop labels never sit on each other and are drawn after every dashed line', () => {
    const root = renderLoops()
    const svg = all(root, (n) => n.nodeName === 'svg' && n.children.some((k) => k.attributes['data-edge-kind'] === 'back'))[0]
    const kids = svg.children
    const labels = kids.filter((n) => n.attributes['data-role'] === 'back-label')
    expect(labels.length).toBeGreaterThan(1)
    const lastBack = Math.max(...kids.map((n, i) => (n.attributes['data-edge-kind'] === 'back' ? i : -1)))
    for (const l of labels) expect(kids.indexOf(l)).toBeGreaterThan(lastBack)
    const box = (l: FakeNode) => ({ x: Number(l.attributes.x), y: Number(l.attributes.y), w: l.textContent.length * 6.2 + 8 })
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      const a = box(labels[i]), b = box(labels[j])
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && Math.abs(a.y - b.y) < 14
      expect(overlap ? `${labels[i].textContent} on ${labels[j].textContent}` : '').toBe('')
    }
  })

  test('a box is red when its step failed or looped, as the legend says (Commits looping with no failure is red too)', () => {
    const data = makeReportFixture()
    const flow = WorkFlowModel.build(data.events, data.config)
    const looped = flow.steps.filter((st) => st.loops > 0 && st.failed === 0)
    expect(looped.length).toBeGreaterThan(0)
    const root = renderAt('#work/flow', data)
    for (const st of flow.steps) {
      const node = all(root, (n) => n.attributes['data-step-id'] === st.id && n.attributes.role === 'button')[0]
      const rect = all(node, (n) => n.nodeName === 'rect')[0]
      const problem = st.failed > 0 || st.loops > 0 || st.level === 'high'
      expect({ step: st.id, red: rect.attributes.stroke === 'var(--bad)' }).toEqual({ step: st.id, red: problem })
    }
  })
})

describe('WorkFlowPage: what the boxes count', () => {
  test('the footnote says which boxes hold calls and that Commits and Plans are not calls, with the step-time total', () => {
    const text = renderAt('#work/flow').textContent
    expect(text).toMatch(/Reads code, Edits code, Runs tests and Fixes hold \d+ of the \d+ calls\. The other \d+ (is|are) not drawn, such as git add, a build or a blocked command/)
    expect(text).toContain('Commits and Plans are not calls.')
    // the calls left out are named once, not twice
    expect(text.match(/not drawn/g)?.length ?? 0).toBeLessThanOrEqual(2) // once here, once in the shares line ("calls not drawn N%")
    expect(text).not.toContain('more are not drawn')
    expect(text).toMatch(/Shares are of (\d+m )?\d+s, the agent's step time: all logged time except waiting for your prompt or your answer\./)
  })
})

describe('WorkFlowPage go-back lines', () => {
  test('each go-back line has its own height where it leaves and enters a box, and its own arrowhead', () => {
    const root = renderLoops()
    const svg = all(root, (n) => n.nodeName === 'svg' && n.children.some((k) => k.attributes['data-edge-kind'] === 'back'))[0]!
    const backs = svg.children.filter((n) => n.attributes['data-edge-kind'] === 'back')
    expect(backs.length).toBeGreaterThan(1)
    const seen = new Map<string, number[]>()
    for (const p of backs) {
      const n = p.attributes.d!.match(/-?\d+(\.\d+)?/g)!.map(Number)
      for (const [box, y] of [[p.attributes['data-from']!, n[1]!], [p.attributes['data-to']!, n[n.length - 1]!]] as const) {
        const ys = seen.get(box) ?? []
        expect(ys).not.toContain(y)
        seen.set(box, [...ys, y])
      }
    }
    const heads = svg.children.filter((n) => n.attributes['data-edge-kind'] === 'back-head').map((h) => h.attributes.points)
    expect(heads.length).toBe(backs.length)
    expect(new Set(heads).size).toBe(heads.length)
  })
})

describe('WorkFlowPage: the spine between two steps no task went between', () => {
  test('is faint and dashed, and names what the step usually follows, as Overview does', () => {
    const data = makeReportFixture()
    const flow = WorkFlowModel.build(data.events, data.config)
    const after = WorkFlowModel.usuallyAfter(flow)
    const root = renderAt('#work/flow', data)
    const faint = all(root, (n) => n.attributes?.['data-faint'] === 'true')
    const gaps = flow.steps.filter((st, i) => i > 0 && !flow.edges.some((e) => !e.back && e.from === flow.steps[i - 1]!.id && e.to === st.id))
    expect(gaps.length).toBeGreaterThan(0)
    expect(faint.length).toBe(gaps.length)
    for (const [, from] of after) expect(root.textContent).toContain(`usually after ${from}`)
  })
})
