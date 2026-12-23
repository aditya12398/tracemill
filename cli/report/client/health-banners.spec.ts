import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../demo/demo-data'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import type { ReportData } from '../report-data'
import { HealthBanners } from './health-banners'

const demo = DemoData.build()

function makeData(overrides: Partial<ReportData> = {}): ReportData {
  return {
    caseName: 'demo-shop',
    periodLabel: 'last 30 days',
    generatedAt: Date.UTC(2026, 11, 20),
    cliPath: '/tmp/cli/main.ts',
    eventsRoot: '/tmp/events',
    pipelineDir: '/tmp/pipeline',
    events: demo.events,
    config: demo.config,
    dismissed: [],
    sessionNames: demo.sessionNames,
    sessionBranches: demo.sessionBranches,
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

const g = globalThis as { document?: unknown }
let savedDoc: unknown

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]
const cls = (root: FakeNode, name: string): FakeNode[] =>
  all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const banners = (root: FakeNode): FakeNode[] =>
  all(root, (n) => n.attributes['data-health-banner'] !== undefined)

beforeEach(() => {
  savedDoc = g.document
  g.document = new FakeDocument(['app'])
})

afterEach(() => {
  g.document = savedDoc
})

function render(overrides: Parameters<typeof makeData>[0] = {}): FakeNode {
  const host = (g.document as FakeDocument).createElement('div')
  HealthBanners.render(host as unknown as HTMLElement, makeData(overrides))
  return host
}

describe('HealthBanners', () => {
  test('renders nothing when demo is false and health has no active flags', () => {
    const host = render({ demo: false, health: undefined })
    expect(host.children.length).toBe(0)
    expect(banners(host).length).toBe(0)
  })

  test('renders demo banner with exact wording and copy-able backfill command (X-11)', () => {
    const host = render({ demo: true, health: undefined })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual(['demo'])
    expect(host.textContent).toContain('Demo data')
    expect(host.textContent).toContain('You are looking at a sample project. Nothing here is yours.')
    expect(host.textContent).toContain('Import my past sessions')
    expect(cls(host, 'tm-cmd-code').map((c) => c.textContent)).toContain('npx tracemill@beta backfill .')
  })

  test('renders importing banner with exact progress wording and clamped progress bar (X-11)', () => {
    const host = render({ health: { importing: { done: 12, total: 45 } } })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual(['importing'])
    expect(host.textContent).toContain('While importing')
    expect(host.textContent).toContain('Importing 12 of 45 transcripts from this machine. Viewer stays usable.')
    expect(cls(host, 'tm-bar-fill').length).toBe(1)

    const zero = render({ health: { importing: { done: 0, total: 0 } } })
    expect(zero.textContent).toContain('Importing 0 of 0 transcripts from this machine. Viewer stays usable.')
    expect(cls(zero, 'tm-bar-fill')[0].attributes.style).toContain('0%')
  })

  test('renders logUnreadable banner with exact path and chmod 600 fix (X-11)', () => {
    const host = render({ health: { logUnreadable: '~/.tracemill/log.jsonl' } })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual(['logUnreadable'])
    expect(host.textContent).toContain('Log unreadable')
    expect(host.textContent).toContain('~/.tracemill/log.jsonl cannot be read. Fix: chmod 600 on that file, then reload.')
    expect(banners(host)[0].attributes.class).toContain('bad')
  })

  test('renders recorderOff banner with exact doctor wording and copy-able command (X-11)', () => {
    const host = render({ health: { recorderOff: true } })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual(['recorderOff'])
    expect(host.textContent).toContain('Recorder off')
    expect(host.textContent).toContain('No events arrived in the last session. Run npx tracemill@beta doctor to turn it on.')
    expect(cls(host, 'tm-cmd-code').map((c) => c.textContent)).toContain('npx tracemill@beta doctor')
  })

  test('renders logGap banner with exact missing range wording (X-11)', () => {
    const host = render({ health: { logGap: { from: 118, to: 131 } } })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual(['logGap'])
    expect(host.textContent).toContain('Gap in the log')
    expect(host.textContent).toContain('Events 118 to 131 are missing. Shown as a gap, never hidden.')
  })

  test('stacks all 5 active banners cleanly in a single container', () => {
    const host = render({
      demo: true,
      health: {
        importing: { done: 12, total: 45 },
        logUnreadable: '/tmp/log.jsonl',
        recorderOff: true,
        logGap: { from: 118, to: 131 },
      },
    })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual([
      'demo',
      'importing',
      'logUnreadable',
      'recorderOff',
      'logGap',
    ])
  })

  test('says that scores were not read, with the command to run and the reason as plain text', () => {
    const host = render({ health: { dbUnreadable: 'file is not a database <script>x</script>' } })
    expect(banners(host).map((b) => b.attributes['data-health-banner'])).toEqual(['dbUnreadable'])
    expect(host.textContent).toContain('mean not read, not zero')
    expect(host.textContent).toContain('npx tracemill@beta migrate')
    expect(all(host, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
  })

  test('renders hostile logUnreadable path as literal text with no script or img elements', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const host = render({ health: { logUnreadable: hostile } })
    expect(all(host, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(host, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(host.textContent).toContain(`${hostile} cannot be read. Fix: chmod 600 on that file, then reload.`)
  })
})
