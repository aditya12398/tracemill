import type { Fact, FactId } from '../facts/fact'
import { FactCatalogue } from '../facts/fact-catalogue'
import { FactTemplate } from '../facts/fact-template'
import { FactWords } from './words/fact-words'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { Format } from '../../viewer/client/format'
import { CostModel } from './cost-model'
import { FinishedTasks } from './finished-tasks'
import { OverviewModel } from './overview-model'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { OverviewPage } from './overview-page'
import { ReportShell } from './report-shell'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] =>
  all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const serialize = (n: FakeNode): string => {
  if (n.nodeName === '#text') return n.textContent
  const attrs = Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
  return `<${n.nodeName}${attrs}>${n.children.map(serialize).join('')}</${n.nodeName}>`
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  const doc = new FakeDocument(['app'])
  const docEl = new FakeNode('html')
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = docEl
  g.document = doc
  g.localStorage = { getItem: () => null, setItem: () => {} }
  g.location = { hash: '#overview' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderOverview(data = makeReportFixture()): FakeNode {
  const pages = DefaultPages.create().register('overview', 'main', OverviewPage.render)
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

const demo = DemoData.build()
/** the two costliest demo patterns, with the steps the database would hold */
const flagged = (tool: string, status: string, n: number): string[] => demo.events.filter((e) => e.raw_tool === tool && e.outcome.status === status).slice(0, n).map((e) => e.id)
const mode = (id: string, name: string, count: number, lostMs: number, stepIds: string[]) => ({
  ...makeReportFixture().failureModes[0]!, id, name, count, lostMs, tokens: 0, stepIds,
})
const MODES = [mode('loop', 'Repeated failing step (retries)', 47, 517_000, flagged('Bash', 'fail', 6)), mode('rework', 'Redone work (rework)', 125, 125_000, flagged('Edit', 'ok', 6))]
const demoData = () => makeReportFixture({ events: demo.events, failureModes: MODES })
const renderDemo = (): FakeNode => renderOverview(demoData())
/** every flagged step once */
function union(data: ReturnType<typeof demoData>): number {
  const ids = new Set(data.failureModes.flatMap((m) => m.stepIds ?? []))
  return data.events.filter((e) => ids.has(e.id)).reduce((sum, e) => sum + (e.duration_ms ?? 0), 0)
}

describe('OverviewPage', () => {
  test('numbers row is score, time lost, tokens per finished task, finished of asked', () => {
    const stats = cls(renderDemo(), 'tm-stat')
    expect(stats.map((n) => cls(n, 'tm-num-label')[0].textContent)).toEqual([
      'score out of 100, usual 66, early estimate', 'lost to repeated mistakes', 'tokens per finished task; lost tokens not measured', 'tasks finished, of those you asked for',
    ])
    const [score, lost, tokens, tasks] = stats.map((n) => cls(n, 'tm-num')[0])
    expect(score.attributes.class).toContain('key')
    expect(cls(score, 'tm-grade')).toHaveLength(1)
    expect(lost.textContent).toBe(Format.duration(union(demoData())))
    expect(lost.attributes.class).toContain('bad')
    expect(tokens.textContent).toBe(Format.count(Math.round(CostModel.perFinishedTask(demo.events, demo.config)!.perTask)))
    expect(tasks.textContent).toBe(`${FinishedTasks.count(demo.events, demo.config)} of ${new Set(demo.events.map(TaskTags.key)).size}`)
    expect(stats[1].textContent).toContain('Time of every step that a mistake pattern flagged.')
  })

  test('the answer says how it is doing against usual and how many things to fix', () => {
    expect(all(renderDemo(), (n) => n.nodeName === 'h2')[0].textContent).toBe('Doing fairly, 6 points above your usual. Three things to fix first.')
  })

  test('nothing measured reads "not measured", never 0', () => {
    const events = demo.events.map((e) => ({ ...e, duration_ms: 0, tokens: { ...e.tokens, output: 0 } }))
    const root = renderOverview(makeReportFixture({ events, failureModes: MODES, score: null }))
    expect(cls(root, 'tm-num').slice(0, 3).map((n) => n.textContent)).toEqual(['not measured', 'not measured', 'not measured'])
  })

  test('must fix lists the top three, each with its figures and a fix to copy; the first is the button', () => {
    const list = all(renderDemo(), (n) => n.attributes['data-block-id'] === 'overview.attention')[0]
    const rows = cls(list, 'tm-otp-row')
    expect(rows).toHaveLength(3)
    expect(cls(rows[0], 'tm-otp-name')[0].textContent).toBe('Repeated failing step')
    expect(cls(rows[0], 'tm-otp-stat')[0].children[0]!.textContent).toBe('8m 37s lost · 47 steps')
    const buttons = all(list, (n) => n.nodeName === 'button')
    expect(buttons.map((b) => b.textContent)).toEqual(['Copy the fix', 'Copy the fix ›', 'Copy the fix ›'])
    expect(buttons[0].attributes.class).toContain('tm-btn-primary')
  })

  test('a broken built-in rule is named with its count of tasks', () => {
    const drift = OverviewModel.drift(demoData())
    expect(drift.brokenRule).toEqual({ name: 'Read a file before editing it', times: 5 })
    expect(drift.asked).toBe(new Set(demo.events.map(TaskTags.key)).size)
    expect(drift.finished).toBe(FinishedTasks.count(demo.events, demo.config))
    expect(renderDemo().textContent).toContain('Rule broken: read a file before editing it')
  })

  test('no rule broken: no rule row', () => {
    const reads = demo.events.filter((e) => e.raw_tool === 'Read')
    expect(OverviewModel.drift(makeReportFixture({ events: reads })).brokenRule).toBeNull()
    expect(renderOverview(makeReportFixture({ events: reads, failureModes: MODES })).textContent).not.toContain('Rule broken')
  })

  test('method and caveat text is only in the side panel', () => {
    const page = renderDemo()
    expect(cls(page, 'tm-side-panel')).toHaveLength(0)
    for (const moved of ['Shares are of', 'Not listed: the test loop', 'Download .md', 'Show as a table']) expect(page.textContent).not.toContain(moved)
    expect(all(page, (n) => n.nodeName === 'button' && n.textContent === 'How this is worked out ›')).toHaveLength(1)

    g.location = { hash: '#overview?more=method' }
    const panel = cls(renderDemo(), 'tm-side-panel-body')[0]
    for (const moved of ['Shares are of', 'Not listed: the test loop', 'Show as a table', 'Open the full flow ›']) expect(panel.textContent).toContain(moved)
    for (const action of ['Copy as text for an AI chat', 'Download .md', 'Steps as CSV', 'Steps for process-mining tools (XES)']) {
      expect(all(panel, (n) => n.nodeName === 'button' && n.textContent === action)).toHaveLength(1)
    }
  })

  test('every figure says what it is on hover and keyboard focus', () => {
    const root = renderDemo()
    const hinted = cls(root, 'tm-hinted')
    expect(hinted.map((n) => n.attributes.class!.split(' ')[0])).toEqual(['tm-otp-stat', 'tm-otp-stat', 'tm-otp-stat', 'tm-ocf-title', 'tm-ocf-sub'])
    for (const n of hinted) {
      const tip = cls(n, 'tm-hint')[0]!
      expect([n.attributes.tabindex, n.attributes['aria-describedby'], tip.attributes.hidden]).toEqual(['0', tip.attributes.id, ''])
      n.dispatch('focus')
      expect(tip.attributes.hidden).toBeUndefined()
      n.dispatch('blur')
      n.dispatch('click')
      expect(tip.attributes.hidden).toBeUndefined()
    }
    expect(hinted[0]!.textContent).toContain('Time of every step this mistake flagged.')
    expect(hinted[3]!.textContent).toContain('One dot is one tool call. Red means it failed.')
  })

  test('the text to take away has the answer, what was recorded, the numbers and up to six mistakes', () => {
    const copied: string[] = []
    const many = ['loop', 'rework', 'wrong_file', 'syntax_edit', 'tool_error', 'hook_block', 'permission_denial'].map((id, i) => mode(id, id, 10 - i, (10 - i) * 1000, []))
    const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: (t: string) => { copied.push(t); return Promise.resolve() } } } })
    try {
      g.location = { hash: '#overview?more=method' }
      const root = renderOverview(makeReportFixture({ events: demo.events, failureModes: many }))
      all(root, (n) => n.nodeName === 'button' && n.textContent === 'Copy as text for an AI chat')[0]!.dispatch('click')
    } finally {
      Object.defineProperty(globalThis, 'navigator', before)
    }
    const lines = copied[0]!.split('\n')
    expect(lines[0]).toBe('# demo-shop')
    expect(lines[2]).toBe('Doing fairly, 6 points above your usual. Three things to fix first.')
    expect(lines[3]).toMatch(/^demo-shop · last 30 days · \d+ tasks in \d+ sessions · \d+% of tool calls failed · \S+ output tokens$/)
    expect(copied[0]).toContain('- score out of 100, usual 66, early estimate: 72 (B)')
    const mistakes = lines.slice(lines.indexOf('## Needs attention') + 1).filter((l) => l.startsWith('- '))
    expect(mistakes).toHaveLength(6)
    expect(mistakes[0]).toContain(`- Repeated failing step: ${many[0]!.summary} (10s lost · 10 steps). Fix: `)
    expect(mistakes[2]).toContain('- Rule broken: read a file before editing it: ')
  })

  test('the page is the numbers, must fix beside every call, then the flow, with no old tab names', () => {
    const root = renderDemo()
    const text = serialize(root)
    const at = ['tm-stats', 'overview.attention', 'overview.calls', 'overview.flow'].map((k) => text.indexOf(k))
    expect(at.every((x, i) => x > -1 && (i === 0 || x > at[i - 1]!))).toBe(true)
    expect(OldTabScan.find(text)).toEqual([])
  })

  test('every block on the page says what it means (data-evidence-meaning)', () => {
    const root = renderOverview(makeReportFixture({ events: DemoData.build().events }))
    const blocks = all(root, (n) => typeof n.attributes['data-block-id'] === 'string')
    expect(blocks.length).toBeGreaterThanOrEqual(3)
    for (const block of blocks) {
      expect((block.attributes['data-evidence-meaning'] ?? '').trim().length).toBeGreaterThan(0)
    }
  })

  test('renders hostile HTML in caseName, failureModes, and stage names literally without injected elements', () => {
    const hostile = '<script>alert(1)</script><svg onload=alert(1)><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const events = base.events.map((e, i) => (i === 0 ? { ...e, stage: hostile } : e))
    const data = makeReportFixture({
      caseName: hostile,
      events,
      failureModes: [
        {
          ...base.failureModes[0],
          name: hostile,
          summary: hostile,
        },
      ],
    })
    const root = renderOverview(data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script')).toHaveLength(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img')).toHaveLength(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'svg')).toHaveLength(1) // the process strip; an injected svg would make 2
    expect(root.textContent).toContain(hostile)
  })

  test('uses CSS variables only (no hard-coded light hex colors) and no innerHTML or network calls', async () => {
    const files = [
      await Bun.file(`${import.meta.dir}/overview-page.ts`).text(),
      await Bun.file(`${import.meta.dir}/overview-model.ts`).text(),
      await Bun.file(`${import.meta.dir}/words/overview-words.ts`).text(),
    ]
    for (const src of files) {
      expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/)
      expect(src).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon/)
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    }
  })
})
describe('OverviewPage: the flow and the other pages', () => {
  test('one event kind only: no strip', () => {
    const reads = makeReportFixture().events.filter((e) => e.raw_tool === 'Read')
    expect(serialize(renderOverview(makeReportFixture({ events: reads })))).not.toContain('tm-ofs-svg')
  })

  test('the harness curve and the AI check live on their own pages', () => {
    const judge = { ...makeReportFixture().judge, answers: { yes: 5, no: 2, unsure: 1 } }
    const root = renderOverview(makeReportFixture({ judge }))
    expect(cls(root, 'tm-dotfield')).toHaveLength(0)
    expect(cls(root, 'tm-answers-row')).toHaveLength(0)
    // the top tabs still reach both: the curve is on Troubleshoot › Growth
    const tab = cls(root, 'tm-tab').filter((t) => t.textContent === 'Troubleshoot')
    expect(tab.map((t) => t.attributes.href)).toEqual(['#problems/mistakes'])
    g.location = { hash: '#problems/mistakes' }
    const troubleshoot = renderOverview(makeReportFixture({ judge }))
    expect(cls(troubleshoot, 'tm-section-link').filter((a) => a.textContent === 'Growth').map((a) => a.attributes.href)).toEqual(['#problems/growth'])
  })
})
