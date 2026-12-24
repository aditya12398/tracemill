import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { FirstRunPage } from './first-run-page'
import { ReportShell } from './report-shell'

const demo = DemoData.build()

function makeData(overrides: Partial<ReportData> = {}): ReportData {
  return {
    caseName: 'demo-shop',
    periodLabel: 'last 30 days',
    generatedAt: Date.UTC(2026, 11, 20),
    cliPath: '/tmp/cli/main.ts',
    eventsRoot: '/tmp/events',
    pipelineDir: '/tmp/pipeline',
    events: [],
    config: demo.config,
    dismissed: [],
    sessionNames: {},
    sessionBranches: {},
    truncated: null,
    score: null,
    scoresByMode: { build: null, fix: null, research: null, ops: null },
    scoresByScope: { session: {}, week: {} },
    usualScore: null,
    hotspots: {
      all: { case_name: 'demo-shop', window: 'all', generatedAt: 0, totalFiles: 0, rankedFiles: 0, files: [], signalsMissing: [] },
      d30: { case_name: 'demo-shop', window: '30d', generatedAt: 0, totalFiles: 0, rankedFiles: 0, files: [], signalsMissing: [] },
    },
    failures: { kind: 'failures', columns: [], rows: [], total: 0, cut: false, note: null, content: 'off', notices: [] },
    failureModes: [],
    benchmarks: null,
    judge: { active: 'claude', activeLabel: 'Your Claude (Haiku)', localFound: null, rows: [], tokensUsed: 0 },
    dbStats: null,
    health: undefined,
    demo: false,
    evidenceAudit: { shown: 0, total: 0, missing: [] },
    contentOn: false,
    ...overrides,
  }
}

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
let store: Map<string, string>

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
  store = new Map()
  const doc = new FakeDocument(['app'])
  const docEl = new FakeNode('html')
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = docEl
  g.document = doc
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  }
  g.location = { hash: '#overview' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderShell(hash: string, data: ReportData): FakeNode {
  g.location = { hash }
  const pages = DefaultPages.create()
  pages.firstRun = (host, ctx) => FirstRunPage.render(host, ctx)
  pages.register('settings', 'judge', (host) => {
    const h = (g.document as FakeDocument).createElement('h2')
    h.textContent = 'Settings judge sentinel'
    host.appendChild(h as unknown as HTMLElement)
  })
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('FirstRunPage', () => {
  test('renders exact board 25 heading, subtitle, 3 numbered steps, 3 copy commands, 5-tab preview, and trajectory footer at #overview with events: [] (L-06)', () => {
    const data = makeData({ events: [], caseName: 'demo-shop', health: undefined, demo: false })
    const root = renderShell('#overview', data)
    const text = root.textContent

    expect(text).toContain('Nothing recorded for this project yet')
    expect(text).toContain(
      'Tracemill records while you work in Claude Code. Start a session in this folder and come back. The report builds itself when a session starts and ends.',
    )

    expect(text).toContain('Do this now')
    expect(text).toContain('Open Claude Code in your project folder.')
    expect(text).toContain('Work as usual. Nothing to turn on, and no tokens are used to record.')
    expect(text).toContain('Refresh this page after your first session.')

    const stepNums = cls(root, 'tm-first-step-num').map((n) => n.textContent)
    expect(stepNums).toEqual(['1', '2', '3'])

    expect(text).toContain('Or look around first')
    expect(text).toContain('See the report with made-up data')
    expect(text).toContain('Bring in past sessions Claude Code still has')
    expect(text).toContain('Bring in a log from another tool')

    const cmds = cls(root, 'tm-cmd-code').map((n) => n.textContent)
    expect(cmds).toEqual([
      'npx tracemill@beta demo',
      'npx tracemill@beta backfill .',
      'npx tracemill@beta import <file> --case demo-shop',
    ])
    expect(cls(root, 'tm-cmd-copy').length).toBe(3)

    expect(text).toContain('After a few sessions')
    expect(text).toContain('Overview: your score and what to fix first')
    expect(text).toContain('Score: how it is worked out')
    expect(text).toContain('Work: the flow of a task, step by step')
    expect(text).toContain('Troubleshoot: repeated mistakes, their fixes and the evidence')
    expect(text).toContain('Compare: before and after, and setups')

    expect(text).toContain(
      'Your steps are kept in a local database of trajectories, so you can look for patterns later.',
    )
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('uses ctx.data.caseName in the import command and falls back to demo-shop when empty', () => {
    const custom = renderShell('#overview', makeData({ events: [], caseName: 'acme-web' }))
    expect(cls(custom, 'tm-cmd-code').map((n) => n.textContent)).toContain(
      'npx tracemill@beta import <file> --case acme-web',
    )

    const empty = renderShell('#overview', makeData({ events: [], caseName: '   ' }))
    expect(cls(empty, 'tm-cmd-code').map((n) => n.textContent)).toContain(
      'npx tracemill@beta import <file> --case demo-shop',
    )
  })

  test('still renders Settings at #settings/judge when events: []', () => {
    const root = renderShell('#settings/judge', makeData({ events: [] }))
    expect(root.textContent).toContain('Settings judge sentinel')
    expect(root.textContent).not.toContain('Nothing recorded for this project yet')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })

  test('renders active logUnreadable and recorderOff banners alongside first-run instructions', () => {
    const unreadable = renderShell(
      '#overview',
      makeData({ events: [], health: { logUnreadable: '/path/log.jsonl' } }),
    )
    expect(unreadable.textContent).toContain('Log unreadable')
    expect(unreadable.textContent).toContain('/path/log.jsonl cannot be read. Fix: chmod 600 on that file, then reload.')
    expect(unreadable.textContent).toContain('Nothing recorded for this project yet')

    const off = renderShell(
      '#overview',
      makeData({ events: [], health: { recorderOff: true } }),
    )
    expect(off.textContent).toContain('Recorder off')
    expect(off.textContent).toContain('No events arrived in the last session. Run npx tracemill@beta doctor to turn it on.')
    expect(off.textContent).toContain('Nothing recorded for this project yet')
  })

  test('renders hostile caseName and logUnreadable path as literal text with no script or img elements', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const root = renderShell(
      '#overview',
      makeData({
        events: [],
        caseName: hostile,
        health: { logUnreadable: hostile },
      }),
    )
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(cls(root, 'tm-cmd-code').some((c) => c.textContent.includes(hostile))).toBe(true)
    expect(root.textContent).toContain(`${hostile} cannot be read.`)
  })
})
