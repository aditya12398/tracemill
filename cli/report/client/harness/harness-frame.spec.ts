import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { DefaultPages } from '../default-pages'
import { ReportRouter } from '../report-router'
import { ReportShell } from '../report-shell'
import { HarnessSample } from './harness-sample'
import { HarnessSource } from './harness-source'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
const hasClass = (n: FakeNode, c: string): boolean => String(n.attributes.class ?? '').split(/\s+/).includes(c)

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
  return root
}

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
})

afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('Harness frame and routes', () => {
  // this version records no fix rounds, so the tab opens on Gaps, the page with something to act on
  test('router knows the harness sections and defaults to gaps', () => {
    expect(ReportRouter.parse('#harness')).toEqual({ tab: 'harness', section: 'gaps' })
    for (const s of ['growth', 'gaps', 'fixes', 'process', 'stage']) expect(ReportRouter.parse(`#harness/${s}`).section).toBe(s)
  })

  test('without harness data a page shows the empty state and a sample link, never zeros', () => {
    const root = renderAt('#harness/growth')
    expect(all(root, (n) => hasClass(n, 'tm-empty-state')).length).toBe(1)
    const link = all(root, (n) => n.nodeName.toLowerCase() === 'a' && String(n.attributes.href ?? '').includes('?sample=1'))
    expect(link.length).toBe(1)
    expect(all(root, (n) => hasClass(n, 'tm-harness-tag')).length).toBe(0)
  })

  test('?sample=1 labels every view as sample data', () => {
    const root = renderAt('#harness/gaps?sample=1')
    const tag = all(root, (n) => hasClass(n, 'tm-harness-tag'))
    expect(tag.length).toBe(1)
    expect(tag[0].textContent).toContain('Sample data')
  })

  test('logs-only data says it was seen in your logs; in the demo report it says sample project', () => {
    const data = { ...HarnessSample.data(), source: 'recorded' as const }
    const mine = all(renderAt('#harness/gaps', { harness: data } as Partial<ReportData>), (n) => hasClass(n, 'tm-harness-tag'))[0].textContent
    expect(mine).toContain('Seen in your logs')
    expect(mine).not.toContain('Recorded results')
    const demo = all(renderAt('#harness/gaps', { harness: data, demo: true } as Partial<ReportData>), (n) => hasClass(n, 'tm-harness-tag'))[0].textContent
    expect(demo).toContain('Sample project')
  })

  test('real harness data wins over the sample switch and is labelled by its source', () => {
    const data = { ...HarnessSample.data(), source: 'recorded' as const }
    const view = HarnessSource.of({ ...makeReportFixture(), harness: data } as ReportData, { tab: 'harness', section: 'growth', query: { sample: '1' } })
    expect(view?.sample).toBe(false)
    expect(view?.data.source).toBe('recorded')
  })

  test('a record of gaps with no rounds yet does not hide the sample when it is asked for, and is shown when it is not', () => {
    const observed = { ...HarnessSample.data(), source: 'recorded' as const, rounds: [], fixes: [] }
    const at = (query?: Record<string, string>) => HarnessSource.of({ ...makeReportFixture(), harness: observed } as ReportData, { tab: 'harness', section: 'growth', query })
    expect(at({ sample: '1' })?.sample).toBe(true)
    expect(at()?.data).toBe(observed)
  })

  const observed = () => ({ ...HarnessSample.data(), source: 'recorded' as const, rounds: [], baseline: null, fixes: [], processBefore: undefined, processAfter: undefined })
  const SOON = 'Coming soon. This is what the page will show. Every number here is made up, and its commands do not work yet.'

  test('the demo report says coming soon on the unbuilt pages and links to the sample; it never opens on it', () => {
    for (const s of ['growth', 'fixes', 'process']) {
      const root = renderAt(`#harness/${s}`, { demo: true, harness: observed() } as Partial<ReportData>)
      expect(root.textContent).toContain('Coming soon')
      expect(root.textContent).not.toContain('Sample data')
      const links = all(root, (n) => n.attributes.href === `#harness/${s}?sample=1`)
      expect(links.map((n) => n.textContent)).toEqual(['See this page with sample data ›'])
    }
  })

  test('the sample opened from the link is labelled as made up and coming soon', () => {
    for (const s of ['growth', 'fixes', 'process']) {
      const root = renderAt(`#harness/${s}?sample=1`, { demo: true, harness: observed() } as Partial<ReportData>)
      expect(all(root, (n) => hasClass(n, 'sample')).length).toBe(1)
      expect(root.textContent).toContain('Sample data')
      expect(root.textContent.split(SOON).length).toBe(2)
    }
  })

  test('the demo keeps its own gaps, which are built, and measured rounds always win over the example', () => {
    const gaps = renderAt('#harness/gaps', { demo: true, harness: observed() } as Partial<ReportData>)
    expect(gaps.textContent).toContain('Sample project')
    expect(gaps.textContent).not.toContain('Coming soon')
    const measured = { ...HarnessSample.data(), source: 'recorded' as const }
    expect(HarnessSource.of({ ...makeReportFixture(), demo: true, harness: measured } as ReportData, { tab: 'harness', section: 'growth' })?.sample).toBe(false)
  })

  test('a report of real work never opens on made-up numbers; each unbuilt page offers the example as a link', () => {
    for (const s of ['growth', 'fixes', 'process']) {
      const root = renderAt(`#harness/${s}`, { harness: observed() } as Partial<ReportData>)
      expect(root.textContent).not.toContain('Sample data')
      expect(all(root, (n) => n.attributes.href === `#harness/${s}?sample=1`).length).toBe(1)
    }
  })

  test('the example names no real model or project, so no made-up score is pinned on one', () => {
    expect(JSON.stringify(HarnessSample.data())).not.toMatch(/qwen|little-coder|"Pi"/i)
  })

  test('stage view renders full screen: no header tabs or section links', () => {
    const root = renderAt('#harness/stage?sample=1')
    expect(hasClass(root, 'tm-stage-app')).toBe(true)
    expect(all(root, (n) => hasClass(n, 'tm-tabs')).length).toBe(0)
    expect(all(root, (n) => hasClass(n, 'tm-section-links')).length).toBe(0)
  })

  test('the sample tells one honest story: removed fixes have no undo command, observed gaps claim no tasks lost', () => {
    const s = HarnessSample.data()
    for (const f of s.fixes) if (f.status === 'removed') expect(f.undoCommand).toBe(null)
    for (const gap of s.gaps) if (gap.basis === 'observed') expect(gap.tasksLost).toBe(null)
    for (const gap of s.gaps) if (gap.tasksLost !== null) expect(gap.tasksLost).toBeLessThanOrEqual(gap.tasksHit)
  })
})
