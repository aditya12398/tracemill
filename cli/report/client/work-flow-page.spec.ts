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
  test('renders full report shell at #work/flow with With loops default and no state-space wording', () => {
    const root = renderAt('#work/flow')
    const text = root.textContent

    expect(text).toContain('Main path')
    expect(text).toContain('With loops')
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
})
