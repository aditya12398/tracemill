import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { ReportDigest } from './report-digest'
import { ReportSummary } from './report-summary'
import { Shell, type ShellData } from './shell'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DemoData } from '../../demo/demo-data'

const demo = DemoData.build()
const data = (): ShellData => ({ ...demo, truncated: null })
const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown }
let saved: [unknown, unknown, unknown]

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage]
  g.document = new FakeDocument(['app'])
  g.localStorage = { getItem: () => null, setItem: () => {} }
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage] = saved
})

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [...(pred(root) ? [root] : []), ...root.children.flatMap((c) => all(c, pred))]
const cls = (root: FakeNode, name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))

function app(hash: string): FakeNode {
  g.location = { hash }
  const root = new FakeDocument(['app']).createElement('div')
  Shell.render(root as unknown as HTMLElement, data())
  return root
}

const sum = (text: string): number => [...text.matchAll(/(\d+) (?:committed|corrected|left failing|tests passed with no commit|no commit or test)/gi)].reduce((n, m) => n + Number(m[1]), 0)

describe('how tasks ended, on screen', () => {
  test('the overview says it in one line that leads to Variants', () => {
    const line = cls(app('#overview'), 'ended-line')[0]
    expect(line.attributes.href).toBe('#variants')
    expect(line.textContent).toMatch(/\d+ committed · \d+ corrected · \d+ left failing/)
  })

  test('Variants counts every task once, and labels each colour', () => {
    const root = app('#variants')
    const keys = cls(root, 'ending-key')
    expect(keys.map((k) => k.textContent.replace(/ \d+$/, ''))).toEqual(['Corrected', 'Left failing', 'Committed', 'Tests passed, no commit', 'No commit or test'])
    expect(keys.reduce((n, k) => n + Number(k.textContent.match(/\d+$/)![0]), 0)).toBe(26)
    expect(cls(root, 'headline')[0].textContent).toContain('of 26 tasks ended in a commit')
  })

  test('a path taken by fewer than 10 tasks is not given a rate', () => {
    const root = app('#variants')
    const rows = cls(root, 'variant')
    expect(rows.length).toBeGreaterThan(0)
    const small = rows.filter((r) => cls(r, 'ending-few').length > 0)
    expect(small.length).toBeGreaterThan(0)
    for (const row of small) expect(cls(row, 'ending-few')[0].textContent).toMatch(/too few to judge/)
    expect(rows.length).toBeGreaterThanOrEqual(small.length)
  })

  test('the written report carries the totals', () => {
    const line = ReportDigest.markdown(data()).split('\n').find((l) => l.startsWith('- How tasks ended:'))!
    expect(sum(line)).toBe(26)
  })
})

describe('applied rules on Proposals', () => {
  const applied = () => {
    // a rule built from findings, so there is something to count afterwards
    const p = ReportSummary.of(demo).proposals.find((x) => x.kinds.length > 0)!
    return [{ id: p.id, text: 'Stop after two failed runs.', target: p.target, kinds: p.kinds, ts: Date.UTC(2026, 11, 9) }]
  }
  const render = (): FakeNode => {
    g.location = { hash: '#proposals' }
    const root = new FakeDocument(['app']).createElement('div')
    Shell.render(root as unknown as HTMLElement, { ...data(), applied: applied() })
    return root
  }

  test('show their rate before and after, and are no longer offered', () => {
    const root = render()
    const rows = cls(root, 'applied-rule')
    expect(rows.length).toBe(1)
    expect(rows[0].textContent).toContain('Stop after two failed runs.')
    expect(rows[0].textContent).toContain('Applied 9 Dec 2026')
    expect(cls(rows[0], 'effect-verdict')[0].textContent).toBe('More findings')
    expect(rows[0].textContent).toContain('per 100 tasks')
    expect(ReportSummary.of({ ...demo, applied: applied() }).proposals.map((p) => p.id)).not.toContain(applied()[0].id)
  })

  test('are written into the report', () => {
    expect(ReportDigest.markdown({ ...demo, applied: applied() })).toContain('## Applied guardrails')
  })
})

describe('the Checks tab', () => {
  test('shows each rule with how often it held, and a sentence for the whole', () => {
    const root = app('#checks')
    expect(cls(root, 'headline')[0].textContent).toMatch(/The rules held in \d+% of their checks\. A check is one rule on one task\./)
    expect(cls(root, 'rule-name').map((n) => n.textContent)).toEqual(['Test before commit', 'Read a file before editing it', 'Stop after two failures'])
    for (const row of cls(root, 'rule-row')) expect(cls(row, 'rule-count')[0].textContent).toMatch(/^\d+ of \d+ tasks$|^Nothing to check yet$/)
  })

  test('lists the tasks that broke a rule, each leading to the timeline', () => {
    const root = app('#checks')
    const row = cls(root, 'rule-row').find((r) => cls(r, 'breach').length > 0)!
    expect(row).toBeDefined()
    const breach = cls(row, 'breach')[0]
    expect(cls(breach, 'breach-why')[0].textContent.length).toBeGreaterThan(0)
    expect(all(breach, (n) => n.nodeName === 'a')[0].attributes.href).toBe('#timeline')
  })

  test('is written into the report', () => {
    expect(ReportDigest.markdown(data())).toContain('## Rules of working')
  })
})

describe('downloads on the overview', () => {
  test('offer the log as CSV and XES, without what was typed', () => {
    const root = app('#overview')
    for (const format of ['csv', 'xes']) {
      const link = all(root, (n) => n.attributes['data-control'] === `download-${format}`)[0]
      expect(link.attributes.download).toBe(`demo-shop.${format}`)
      link.dispatch('click')
      expect(link.attributes.href.startsWith('data:text/')).toBe(true)
      expect(decodeURIComponent(link.attributes.href)).not.toContain('take card payments')
    }
  })
})
