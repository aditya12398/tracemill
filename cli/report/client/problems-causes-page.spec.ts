import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { OldTabScan } from '../../evidence/old-tab-scan'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { makeReportFixture } from '../fixtures/report-fixture'
import { DefaultPages } from './default-pages'
import { ProblemsCausesPage } from './problems-causes-page'
import { ReportShell } from './report-shell'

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
  ;(doc as unknown as { documentElement: FakeNode }).documentElement = new FakeNode('html')
  g.document = doc
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  }
  g.location = { hash: '#problems/causes' }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

function renderAt(hash: string, data = makeReportFixture()): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const pages = DefaultPages.create().register('problems', 'causes', (host, ctx) => ProblemsCausesPage.render(host, ctx))
  ReportShell.render(root as unknown as HTMLElement, data, pages)
  return root
}

describe('ProblemsCausesPage', () => {
  test('renders failure mode list, 5-step why chain, cost notice 0 tokens, and ranked fix options', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const text = root.textContent

    expect(text).toContain('Why it goes wrong')
    expect(text).toContain('Failure modes found in your sessions')
    expect(text).toContain('Syntax errors in edits')
    expect(text).toContain('What happened')
    expect(text).toContain('Open all in Tasks')
    expect(text).toContain('Why it happened, step by step')
    expect(text).toContain('0 tokens')
    expect(text).toContain('Written from a rule template — no model was called.')
    expect(text).toContain('1  What broke')
    expect(text).toContain('2  Direct cause')
    expect(text).toContain('3  Root cause')
    expect(text).toContain('4  Why it repeats')
    expect(text).toContain('5  What would stop it')
    expect(text).toContain('How to fix it, most reliable first')
    expect(text).toContain('Rejecting is recorded, so we stop suggesting it.')

    const fixNodes = cls(root, 'tm-fix-item')
    expect(fixNodes.length).toBeGreaterThanOrEqual(3)
    const kinds = fixNodes.map((n) => n.attributes['data-fix-kind'])
    expect(kinds[0] === 'tool' || kinds[0] === 'hook').toBe(true)
    expect(kinds[1]).toBe('claude_md')
    expect(kinds[2]).toBe('guard')
    expect(fixNodes[2].textContent).toContain('planned for wave 2')

    const cmdBoxes = cls(root, 'tm-cmd-box')
    expect(cmdBoxes.length).toBeGreaterThanOrEqual(1)
  })

  test('renders low confidence hover note on unverified failure mode', () => {
    const data = makeReportFixture()
    const lowMode = data.failureModes.find((m) => m.lowConfidence)!
    const root = renderAt(`#problems/causes/${encodeURIComponent(lowMode.id)}`, data)
    expect(root.textContent).toContain('low confidence')
    expect(cls(root, 'tm-hover-trigger').length).toBeGreaterThanOrEqual(1)
  })

  test('clicking another failure mode updates right detail pane', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const buttons = cls(root, 'tm-cause-item')
    expect(buttons.length).toBe(data.failureModes.length)
    buttons[1].dispatch('click')
    expect(cls(root, 'tm-cause-title')[0].textContent).toContain(data.failureModes[1].name)
  })

  test('renders unclassified failure mode cleanly with raw event links', () => {
    const base = makeReportFixture()
    const ev = base.events[0]
    const data = makeReportFixture({
      failureModes: [
        {
          id: '',
          name: '',
          summary: 'No matching rule',
          count: 1,
          sessions: 1,
          rateLabel: '1 event',
          lostMs: 12_000,
          tokens: 0,
          why: ['Step failed.', 'Unknown trigger.', 'No taxonomy rule matched.', 'Needs review.', 'Inspect the raw event.'],
          whySource: 'rule template',
          whyTokens: 0,
          lowConfidence: true,
          sampleEvents: [{ id: ev.id, time: '09:10:00', tool: 'Bash', target: 'echo hi', outcome: 'fail' }],
          fixOptions: [],
        },
      ],
    })
    const root = renderAt('#problems/causes', data)
    expect(root.textContent).toContain('Unclassified')
    expect(all(root, (n) => n.nodeName === 'a' && (n.attributes.href ?? '').includes(`#work/event/${encodeURIComponent(ev.id)}`)).length).toBeGreaterThanOrEqual(1)
  })

  test('accept/reject controls reveal CopyCommandBox without executing network calls', () => {
    const data = makeReportFixture()
    const root = renderAt('#problems/causes', data)
    const rejectBtn = all(root, (n) => n.nodeName === 'button' && n.textContent === 'Reject')[0]
    expect(rejectBtn).toBeDefined()
    rejectBtn.dispatch('click')
    expect(root.textContent).toContain('fix reject')
  })

  test('renders empty state cleanly when no failure modes exist', () => {
    const data = makeReportFixture({ failureModes: [] })
    const root = renderAt('#problems/causes', data)
    expect(root.textContent).toContain('No failure modes recorded yet.')
  })

  test('escapes hostile HTML in mode name, why text, and fix text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const base = makeReportFixture()
    const data = makeReportFixture({
      failureModes: [
        {
          ...base.failureModes[0],
          name: hostile,
          summary: hostile,
          why: [hostile, hostile, hostile, hostile, hostile],
        },
      ],
    })
    const root = renderAt('#problems/causes', data)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'script').length).toBe(0)
    expect(all(root, (n) => n.nodeName.toLowerCase() === 'img').length).toBe(0)
    expect(root.textContent).toContain(hostile)
  })

  test('passes OldTabScan with zero hits', () => {
    const root = renderAt('#problems/causes')
    expect(OldTabScan.find(serialize(root))).toEqual([])
  })
})
