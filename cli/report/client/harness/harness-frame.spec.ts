import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { ReportShell } from '../report-shell'
import { HarnessSample } from './harness-sample'
import { HarnessSource } from './harness-source'
import { RetiredRoute } from '../../fixtures/retired-route'

RetiredRoute.open()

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
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), RetiredRoute.harnessPages())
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
  test('without harness data a page says coming soon with one sample link, and no number at all', () => {
    for (const s of ['growth', 'process']) {
      const root = renderAt(`#harness/${s}`)
      const soon = all(root, (n) => hasClass(n, 'tm-soon'))[0]
      expect(soon.textContent).toContain('Coming soon')
      expect(soon.textContent).not.toMatch(/\d/)
      const link = all(root, (n) => n.nodeName.toLowerCase() === 'a' && String(n.attributes.href ?? '').includes('?sample=1'))
      expect(link.map((a) => a.textContent)).toEqual(['See how it would look with sample data ›'])
      expect(all(root, (n) => hasClass(n, 'tm-harness-tag')).length).toBe(0)
    }
  })

  test('coming soon shows the question, the title, one sentence and the link, nothing else', () => {
    const text = (s: string): string => all(renderAt(`#problems/${s}`), (n) => hasClass(n, 'tm-soon'))[0].textContent
    const link = 'See how it would look with sample data ›'
    expect(text('growth')).toBe(`Is my harness getting better?Coming soonThis page will show how much your agent improves as fixes are added and tested.${link}`)
    expect(text('process')).toBe(`What changed in how it works?Coming soonThis page will show how your agent worked before any fixes and how it works today, side by side.${link}`)
    expect(text('stage')).toBe(text('growth'))
  })

  test('no sample number is ever on screen without the line that says so, with the way back', () => {
    for (const s of ['growth', 'process', 'stage', 'stage/2', 'stage/3', 'stage/4']) {
      const root = renderAt(`#problems/${s}?sample=1`)
      const line = all(root, (n) => hasClass(n, 'tm-sample-line'))
      expect(line.length).toBe(1)
      expect(line[0].textContent).toBe('Sample data. Every number here is made up.Back to coming soon ›')
      const back = all(line[0], (n) => n.nodeName === 'a')[0]
      expect(back.attributes.href).toBe(s.startsWith('stage') ? '#problems/growth' : `#problems/${s}`)
    }
  })

  test('?sample=1 labels every view as sample data', () => {
    const root = renderAt('#problems/mistakes?sample=1')
    const tag = all(root, (n) => hasClass(n, 'tm-harness-tag'))
    expect(tag.length).toBe(1)
    expect(tag[0].textContent).toContain('Sample data')
  })

  test('logs-only data says it was seen in your logs; in the demo report it says sample project', () => {
    const data = { ...HarnessSample.data(), source: 'recorded' as const }
    const mine = all(renderAt('#harness/growth', { harness: data } as Partial<ReportData>), (n) => hasClass(n, 'tm-harness-tag'))[0].textContent
    expect(mine).toContain('Seen in your logs')
    expect(mine).not.toContain('Recorded results')
    const demo = all(renderAt('#harness/growth', { harness: data, demo: true } as Partial<ReportData>), (n) => hasClass(n, 'tm-harness-tag'))[0].textContent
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

  test('the demo report opens the unbuilt pages on coming soon, with no made-up number', () => {
    for (const s of ['growth', 'process']) {
      const root = renderAt(`#problems/${s}`, { demo: true, harness: observed() } as Partial<ReportData>)
      expect(all(root, (n) => hasClass(n, 'tm-soon')).length).toBe(1)
      expect(all(root, (n) => hasClass(n, 'sample')).length).toBe(0)
      expect(all(root, (n) => n.attributes.href === `#problems/${s}?sample=1`).length).toBe(1)
    }
  })

  test('the sample opened from the link is labelled as made up, and its panel says coming soon', () => {
    for (const s of ['growth', 'process']) {
      const closed = renderAt(`#harness/${s}?sample=1`, { demo: true, harness: observed() } as Partial<ReportData>)
      expect(all(closed, (n) => hasClass(n, 'sample')).length).toBe(1)
      expect(closed.textContent).toContain('Sample data')
      const open = renderAt(`#harness/${s}?sample=1&more=method`, { demo: true, harness: observed() } as Partial<ReportData>)
      expect(open.textContent.split(SOON).length).toBe(2)
    }
  })

  test('the demo keeps its own mistakes, a page that is built, and measured rounds always win over the example', () => {
    const gaps = renderAt('#problems/mistakes', { demo: true, harness: observed() } as Partial<ReportData>)
    expect(gaps.textContent).not.toContain('Sample data')
    expect(gaps.textContent).not.toContain('Coming soon')
    const measured = { ...HarnessSample.data(), source: 'recorded' as const }
    expect(HarnessSource.of({ ...makeReportFixture(), demo: true, harness: measured } as ReportData, { tab: 'harness', section: 'growth' })?.sample).toBe(false)
  })

  test('a report of real work never opens on made-up numbers; each unbuilt page offers the example as a link', () => {
    for (const s of ['growth', 'process']) {
      const root = renderAt(`#harness/${s}`, { harness: observed() } as Partial<ReportData>)
      expect(root.textContent).not.toContain('Sample data')
      expect(all(root, (n) => n.attributes.href === `#harness/${s}?sample=1`).length).toBe(1)
    }
  })

  test('measured rounds with no process maps: the sample link still leads to the labelled sample', () => {
    const measured = { ...HarnessSample.data(), source: 'recorded' as const, processBefore: undefined, processAfter: undefined }
    expect(all(renderAt('#problems/process', { harness: measured } as Partial<ReportData>), (n) => hasClass(n, 'tm-soon')).length).toBe(1)
    const root = renderAt('#problems/process?sample=1', { harness: measured } as Partial<ReportData>)
    expect(all(root, (n) => hasClass(n, 'tm-sample-line')).length).toBe(1)
    expect(all(root, (n) => n.attributes['data-evidence-meaning'] === 'flow-diagram').length).toBe(2)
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

  test("every sample fix's before and after are the chart's rounds, and its story agrees with its range", () => {
    const s = HarnessSample.data()
    const mean = (round: number): number => s.rounds.find((r) => r.round === round)!.finished!.mean
    for (const f of s.fixes) {
      const added = f.addedRound!
      expect([f.id, f.observed.unseen!.mean]).toEqual([f.id, mean(added)])
      const said = (stage: string): string | undefined => f.story.find((x) => x.stage === stage)?.note
      const gain = Math.round(mean(added) * 100) - Math.round(mean(added - 1) * 100)
      const [, lo, hi] = /\+(\d+) to \+(\d+)/.exec(f.predicted)!.map(Number)
      if (f.status !== 'removed') expect([f.id, gain >= lo && gain <= hi]).toEqual([f.id, true])
      else expect([f.id, gain < lo, said('removed')]).toEqual([f.id, gain < lo, 'missed its predicted range twice'])
    }
  })
})
