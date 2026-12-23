import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { ReportData } from '../../report-data'
import { DefaultPages } from '../default-pages'
import { ReportShell } from '../report-shell'
import { SidePanel } from '../ui/side-panel'
import { ListMemory } from '../ui/templates/list-memory'
import { ListStoryPage } from '../ui/templates/list-story-page'
import type { ListStorySpec } from '../ui/templates/template-types'
import { HARNESS_GROWTH_WORDS } from '../words/harness-growth-words'
import { HARNESS_PROCESS_WORDS } from '../words/harness-process-words'
import { MistakeStory, type Mistake, type Stage } from './mistake-story'

const g = globalThis as { document?: unknown; location?: unknown; localStorage?: unknown; window?: unknown }
let saved: [unknown, unknown, unknown, unknown]
const spies: Array<{ mockRestore(): void }> = []

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
/** every class in `c`, which may name several */
const hasClass = (n: FakeNode, c: string): boolean => c.split(' ').every((one) => String(n.attributes.class ?? '').split(/\s+/).includes(one))
const byClass = (r: FakeNode, c: string): FakeNode[] => all(r, (n) => hasClass(n, c))
const text = (r: FakeNode, c: string): string[] => byClass(r, c).map((n) => n.textContent)

function renderAt(hash: string, overrides: Partial<ReportData> = {}): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, makeReportFixture(overrides), DefaultPages.create())
  return root
}

const stages = (tested: Stage['state']): Stage[] => [
  { name: 'seen', state: 'done', note: 'Seen 4 times in 2 tasks.' },
  { name: 'why', state: 'done', note: 'It failed again.' },
  { name: 'fix', state: 'done', note: 'Offered: a line' },
  { name: 'tested', state: tested, note: tested === 'not-yet' ? 'Not tested yet.' : 'Fewer findings since the rule.' },
  { name: 'kept', state: 'not-yet', note: 'Not kept yet.' },
]
const mistake = (id: string, extra: Partial<Mistake> = {}): Mistake => ({
  id, title: `title ${id}`, lostMs: 60_000, tokens: null, tasksHit: 3, sessions: 2, stages: stages('not-yet'),
  fixCommand: `npx tracemill@beta fix accept ${id}`, fixKind: 'record', source: 'recorded', ...extra,
})
const stub = (list: Mistake[]): void => { spies.push(spyOn(MistakeStory, 'build').mockReturnValue(list)) }

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
  ListMemory.clear()
})
afterEach(() => {
  while (spies.length) spies.pop()!.mockRestore()
  SidePanel.attach(null)
  ;[g.document, g.location, g.localStorage, g.window] = saved
})

describe('Troubleshoot · Mistakes', () => {
  test('the tab list has Troubleshoot and no Harness tab', () => {
    const root = renderAt('#problems/mistakes')
    const tabs = text(root, 'tm-tab')
    expect(tabs).toContain('Troubleshoot')
    expect(tabs).not.toContain('Harness')
    expect(tabs).not.toContain('Diagnostics')
    expect(text(root, 'tm-tab active')).toEqual(['Troubleshoot'])
    expect(text(root, 'tm-section-link')).toEqual(['Mistakes', 'Growth', 'How it works now', 'Evidence', 'Files'])
    expect(text(root, 'active').filter((t) => t === 'Mistakes')).toEqual(['Mistakes'])
  })

  test('the tab opens on Mistakes by default', () => {
    const root = renderAt('#problems')
    expect(byClass(root, 'tm-mistake').length).toBe(1)
  })

  test('rail lists one item per MistakeStory entry', () => {
    const report = makeReportFixture()
    const expected = MistakeStory.build(report, null)
    const root = renderAt('#problems/mistakes')
    const items = byClass(root, 'tm-t2-item')
    expect(items.length).toBe(expected.length)
    expect(items.map((i) => byClass(i, 'tm-t2-item-title')[0].textContent)).toEqual(expected.map((m) => m.title))
    expect(items[1].attributes.href).toBe(`#problems/mistakes/${encodeURIComponent(expected[1].id)}`)
  })

  test('detail has the dot timeline, the fix panel and the numbers column with time lost and tokens', () => {
    const root = renderAt('#problems/mistakes')
    const detail = byClass(root, 'tm-t2-detail')[0]
    const story = byClass(detail, 'tm-fixstory')[0]
    expect(byClass(story, 'tm-fixstory-row').map((r) => byClass(r, 'tm-fixstory-name')[0].textContent)).toEqual(['seen', 'why', 'fix', 'tested', 'kept'])
    expect(byClass(detail, 'tm-term').length).toBe(1)
    const nums = byClass(detail, 'tm-mistake-nums')[0]
    const labels = text(nums, 'tm-num-label')
    expect(labels.some((l) => l.startsWith('lost'))).toBe(true)
    expect(labels).toContain('tokens lost')
    for (const stat of byClass(nums, 'tm-stat')) expect(byClass(stat, 'tm-hint')[0].textContent.length).toBeGreaterThan(0)
  })

  test('real report shows recorded stages only', () => {
    const root = renderAt('#problems/mistakes', { applied: [] })
    expect(root.textContent).not.toContain('Sample data')
    expect(root.textContent).not.toContain('Sample project')
    const rows = byClass(byClass(root, 'tm-fixstory')[0], 'tm-fixstory-row')
    expect(rows[3].textContent).toContain('not yet')
    expect(hasClass(rows[3], 'pending')).toBe(true)
    expect(hasClass(rows[4], 'pending')).toBe(true)
  })

  test('?state=untested keeps only items whose tested stage is not-yet', () => {
    stub([mistake('a'), mistake('b', { stages: stages('done') }), mistake('c'), mistake('d', { stages: stages('not-measured') })])
    const root = renderAt('#problems/mistakes?state=untested')
    expect(text(root, 'tm-t2-item-title')).toEqual(['title a', 'title c'])
    expect(text(root, 'tm-t2-filter')).toEqual(['All 4', 'Not tested yet 2', 'Tested 2'])
    expect(text(root, 'tm-t2-filter active')).toEqual(['Not tested yet 2'])
    expect(byClass(root, 'tm-t2-item')[1].attributes.href).toBe('#problems/mistakes/c?state=untested')
    const tested = renderAt('#problems/mistakes?state=tested')
    expect(text(tested, 'tm-t2-item-title')).toEqual(['title b', 'title d'])
  })

  test('the page renders through ListStoryPage with scope project', () => {
    const seen: ListStorySpec[] = []
    const real = ListStoryPage.render.bind(ListStoryPage)
    spies.push(spyOn(ListStoryPage, 'render').mockImplementation((host, spec) => { seen.push(spec); real(host, spec) }))
    renderAt('#problems/mistakes')
    expect(seen.length).toBe(1)
    expect(seen[0].scope).toBe('project')
  })

  test('a null tasks hit or sessions reads not measured, and a record fix says it records your choice', () => {
    stub([mistake('a', { tasksHit: null, sessions: null, lostMs: null })])
    const root = renderAt('#problems/mistakes')
    const nums = byClass(root, 'tm-mistake-nums')[0]
    const stat = (label: string): FakeNode => byClass(nums, 'tm-stat').find((s) => byClass(s, 'tm-num-label')[0].textContent.startsWith(label))!
    expect(byClass(stat('tasks hit'), 'tm-num')[0].textContent).toBe('not measured')
    expect(byClass(stat('sessions'), 'tm-num')[0].textContent).toBe('not measured')
    expect(byClass(stat('lost'), 'tm-num')[0].textContent).toBe('not measured')
    expect(nums.textContent).toContain('Records your choice')
    expect(text(root, 'tm-t2-item-meta')).toEqual(['time not measured'])
  })

  test('a command fix says it makes the change, with the command to copy', () => {
    stub([mistake('a', { fixKind: 'command', fixCommand: 'npx tracemill@beta hooks add x' })])
    const root = renderAt('#problems/mistakes')
    const nums = byClass(root, 'tm-mistake-nums')[0]
    expect(nums.textContent).toContain('Adds the fix for you')
    expect(byClass(nums, 'tm-mistake-copy')[0].attributes['data-command']).toBe('npx tracemill@beta hooks add x')
  })

  test('time lost sits in the numbers column with its share of all lost time', () => {
    stub([mistake('a', { lostMs: 90_000 }), mistake('b', { lostMs: 30_000 })])
    const root = renderAt('#problems/mistakes')
    const nums = byClass(root, 'tm-mistake-nums')[0]
    expect(byClass(nums, 'tm-num')[0].textContent).toBe('1m 30s')
    expect(text(nums, 'tm-num-label')[0]).toBe('lost, of 2m 0s in all')
    expect(byClass(nums, 'tm-mistake-bar-fill')[0].attributes.style).toContain('75%')
    expect(byClass(root, 'tm-answer-h')[0].textContent).toBe('title a cost 1m 30s of the 2m 0s lost.')
  })

  test('the method is in the side panel', () => {
    const root = renderAt('#problems/mistakes')
    const trigger = all(root, (n) => n.attributes['data-more'] === 'method')
    expect(trigger.length).toBe(1)
    expect(trigger[0].textContent).toBe('How mistakes are found ›')
  })

  test('sample data is labelled when asked for, with the sample fix and its undo command', () => {
    const root = renderAt('#problems/mistakes?sample=1')
    expect(root.textContent).toContain('Sample data')
    expect(byClass(root, 'tm-t2-item').length).toBeGreaterThan(0)
    expect(byClass(root, 'tm-term-title')[0].textContent).toContain('.tracemill/fixes/')
    expect(byClass(root, 'tm-mistake-copy')[0].textContent).toBe('Copy the undo command')
  })

  test('growth, process and stage render under the merged tab', () => {
    const growth = renderAt('#problems/growth')
    expect(text(growth, 'tm-tab active')).toEqual(['Troubleshoot'])
    expect(text(growth, 'tm-section-link active')).toEqual(['Growth'])
    // no rounds in a real report: the summary says so, with the way to the sample
    expect(byClass(growth, 'tm-page-host')[0].textContent).toContain('Coming soon')
    const grown = renderAt('#problems/growth?sample=1')
    expect(byClass(grown, 'tm-page-host')[0].textContent).toContain(HARNESS_GROWTH_WORDS.question)
    expect(byClass(grown, 'tm-hgchart-svg').length).toBe(1)
    const process = renderAt('#problems/process?sample=1')
    expect(text(process, 'tm-section-link active')).toEqual(['How it works now'])
    expect(byClass(process, 'tm-page-host')[0].textContent).toContain(HARNESS_PROCESS_WORDS.question)
    const stage = renderAt('#problems/stage?sample=1')
    expect(stage.attributes.class).toBe('tm-app tm-stage-app')
    expect(byClass(stage, 'tm-stage-host')[0].children.length).toBeGreaterThan(0)
  })

  test('the growth sample link stays on the merged tab', () => {
    const root = renderAt('#problems/growth')
    const links = all(root, (n) => n.nodeName.toLowerCase() === 'a' && String(n.attributes.href ?? '').includes('sample=1'))
    expect(links.map((l) => l.attributes.href)).toEqual(['#problems/growth?sample=1'])
  })
})
