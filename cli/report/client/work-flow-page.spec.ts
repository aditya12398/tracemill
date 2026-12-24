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

const picked = (root: FakeNode): FakeNode[] => all(root, (n) => n.attributes['data-evidence-meaning'] === 'flow-picked-step')
const meaning = (root: FakeNode, id: string): FakeNode[] => all(root, (n) => n.attributes['data-evidence-meaning'] === id)
const panel = (root: FakeNode): FakeNode | undefined => all(root, (n) => n.attributes.role === 'dialog' && (n.attributes.class ?? '').includes('tm-side-panel'))[0]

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
    const how = renderAt('#work/flow?more=how').textContent
    expect(how).toContain('Work flows from the top down.')
    expect(how).toContain('About the full state graph')
    expect(how).toContain('Open the full state graph ›')
    expect(text.toLowerCase()).not.toContain('state-space')

    expect(all(root, (n) => n.attributes['data-edge-kind'] === 'back').length).toBeGreaterThan(0)
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] !== undefined).length).toBeGreaterThanOrEqual(5)
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders full report shell directly at #work/step/Runs%20tests with drawer open', () => {
    const root = renderAt('#work/step/Runs%20tests?more=step')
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
    expect(picked(root).length).toBe(1)

    const bg = all(root, (n) => n.attributes['data-role'] === 'flow-bg')[0]
    bg.dispatch('click')
    expect((g.location as { hash: string }).hash).toBe('#work/flow')
    expect(picked(root).length).toBe(0)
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
    expect(picked(root).length).toBe(0)
    expect(root.textContent).toContain('Show the test loop ›')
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
    const text = panel(renderAt('#work/flow?more=how'))!.textContent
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

describe('WorkFlowPage: answer first', () => {
  test('asks the question, answers it with the headline, and picks nothing', () => {
    const data = makeReportFixture()
    const root = renderAt('#work/flow', data)
    expect(root.textContent).toContain('What does my agent actually do?')
    expect(root.textContent).toContain(WorkFlowModel.build(data.events, data.config).headline)
    expect(picked(root).length).toBe(0)
    expect(panel(root)).toBeUndefined()
  })

  test('the findings are big numbers with their base in words and their links, and no other note stays on the screen', () => {
    const data = makeReportFixture()
    const flow = WorkFlowModel.build(data.events, data.config)
    const root = renderAt('#work/flow', data)
    const found = meaning(root, 'flow-callout')
    expect(found.length).toBe(flow.callouts.length)
    found.forEach((f, i) => {
      expect(all(f, (n) => (n.attributes.class ?? '').split(' ').includes('tm-num')).length).toBe(1)
      expect(all(f, (n) => n.nodeName === 'a')[0].attributes.href).toBe(flow.callouts[i]!.href)
    })
    expect(found[0]!.textContent).toContain("of the agent's step time goes to the test loop")
    expect(found[0]!.textContent).toContain('Running tests alone takes')
    expect(found[1]!.textContent).toContain('of test runs fail')
    const text = root.textContent
    for (const moved of ['Work flows from the top down.', 'Commits and Plans are not calls.', 'Shares are of', 'Box colour:', 'The share is the time', 'About the full state graph', 'Pick a box']) expect(text).not.toContain(moved)
  })

  test('the legend is two lines and How to read this, whose panel holds everything taken off', () => {
    const data = makeReportFixture()
    const flow = WorkFlowModel.build(data.events, data.config)
    const root = renderAt('#work/flow', data)
    const legend = meaning(root, 'flow-legend')[0]!
    expect(legend.textContent).toBe('What came next, thicker is more oftenWent backHow to read this ›')
    all(legend, (n) => n.attributes['data-more'] === 'how')[0].dispatch('click')
    const text = panel(root)!.textContent
    for (const kept of [
      'Work flows from the top down.', 'Pick a box to see its detail', 'Click another box to switch.', 'Fixes are edits made after a failed test run.', 'Commits is each commit made', 'Plans is each planning turn',
      'not drawn', 'of them failed', 'Shares are of', 'The rest of that time:', 'Solid line: what came next', 'Box colour:', 'failed or went back', 'normal',
      'The share is the time from each failure', 'test runs failed', 'About the full state graph', 'Open the full state graph ›',
    ]) expect(text).toContain(kept)
    expect(text).toContain(`${flow.loopBand!.rounds} times, a failed test run`)
    all(panel(root)!, (n) => n.attributes['data-control'] === 'open-full-state-graph')[0].dispatch('click')
    expect(panel(root)).toBeUndefined()
    expect(meaning(root, 'full-state-graph').length).toBe(1)
  })

  test('a picked box shows its name, meaning and three numbers; the rest opens from More about this step', () => {
    const data = makeReportFixture()
    const flow = WorkFlowModel.build(data.events, data.config)
    const fixes = flow.steps.find((s) => s.id === 'Fixes')!
    const root = renderAt('#work/step/Fixes', data)
    const area = picked(root)[0]!
    expect(area.textContent).toContain('Fixes')
    expect(area.textContent).toContain('edits made after a failed test run')
    expect(all(area, (n) => (n.attributes.class ?? '').split(' ').includes('tm-num')).map((n) => n.textContent.length > 0)).toEqual([true, true, true])
    expect(area.textContent).toContain('each, on average')
    expect(area.textContent).toContain('back to Runs tests')
    expect(area.textContent).toContain(String(fixes.count))
    expect(area.textContent).not.toContain('Paths through this step')
    all(area, (n) => n.attributes['data-more'] === 'step')[0].dispatch('click')
    const text = panel(root)!.textContent
    expect(all(panel(root)!, (n) => n.nodeName === 'h2')[0]!.textContent).toBe('Fixes')
    for (const kept of ['Tokens out', 'What it was trying to do', 'Failed or repeated', 'Paths through this step', 'Findings', `Open the ${fixes.count} events`]) expect(text).toContain(kept)
    expect((g.location as { hash: string }).hash).toBe('#work/step/Fixes?more=step')
  })

  test('the close control of the picked step goes back to nothing picked', () => {
    const root = renderAt('#work/step/Fixes')
    const close = all(picked(root)[0]!, (n) => n.attributes['data-control'] === 'close-step-detail')[0]
    expect(close.attributes['aria-label']).toBe('Close step detail')
    close.dispatch('click')
    expect((g.location as { hash: string }).hash).toBe('#work/flow')
    expect(picked(root).length).toBe(0)
  })

  test('a step with no logged duration reads "not measured", never 0', () => {
    const base = makeReportFixture()
    const root = renderAt('#work/step/Fixes', makeReportFixture({ events: base.events.map((e) => ({ ...e, duration_ms: 0 })) }))
    expect(picked(root)[0]!.textContent).toContain('not measured')
  })

  test('no diagram text is under 13px, and the fixed numbered markers are gone', () => {
    const svg = all(renderAt('#work/flow'), (n) => n.nodeName === 'svg' && (n.attributes['aria-label'] ?? '').includes('flow diagram'))[0]!
    for (const t of all(svg, (n) => n.nodeName === 'text')) expect(Number(t.attributes['font-size'])).toBeGreaterThanOrEqual(13)
    expect(all(svg, (n) => n.nodeName === 'circle').length).toBe(0)
  })

  test('go-back lines that do not overlap share a lane', () => {
    const root = renderLoops()
    const backs = all(root, (n) => n.attributes['data-edge-kind'] === 'back').map((p) => p.attributes.d!.match(/-?\d+(\.\d+)?/g)!.map(Number))
    const lanes = backs.map((n) => ({ x: n[2]!, lo: Math.min(n[1]!, n[n.length - 1]!), hi: Math.max(n[1]!, n[n.length - 1]!) }))
    for (let i = 0; i < lanes.length; i++) for (let j = i + 1; j < lanes.length; j++) {
      const a = lanes[i]!, b = lanes[j]!
      if (a.x === b.x) expect(a.hi < b.lo || b.hi < a.lo).toBe(true)
    }
    expect(new Set(lanes.map((l) => l.x)).size).toBeLessThan(lanes.length)
  })

  test('with no go-backs the same layout says so, with the line under the headline kept', () => {
    const data = makeReportFixture()
    const events = data.events.filter((e) => e.event_type === 'user_prompt').slice(0, 1)
    const root = renderAt('#work/flow', makeReportFixture({ events }))
    expect(root.textContent).toContain('What does my agent actually do?')
    expect(root.textContent).toContain('Work moved straight through')
    expect(root.textContent).toContain('Each step moved forward in order')
    expect(root.textContent).toContain('Work stayed on the main path.')
    expect(meaning(root, 'flow-legend').length).toBe(1)
  })
})
