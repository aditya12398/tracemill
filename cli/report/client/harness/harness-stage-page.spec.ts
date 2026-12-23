import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeReportFixture } from '../../fixtures/report-fixture'
import type { ReportData } from '../../report-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { DefaultPages } from '../default-pages'
import { ReportShell } from '../report-shell'
import type { HarnessData } from './harness-data'
import { HarnessSample } from './harness-sample'

const g = globalThis as Record<string, unknown>
let saved: unknown[]

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
const cls = (n: FakeNode, c: string): boolean => String(n.attributes.class ?? '').split(/\s+/).includes(c)
const byClass = (n: FakeNode, c: string): FakeNode[] => all(n, (x) => cls(x, c))

function renderAt(hash: string, harness?: HarnessData): FakeNode {
  g.location = { hash }
  const root = (g.document as FakeDocument).createElement('div')
  const data = harness ? { ...makeReportFixture(), harness } as ReportData : makeReportFixture()
  ReportShell.render(root as unknown as HTMLElement, data, DefaultPages.create())
  g.root = root
  return root
}
const key = (k: string): void => (g.window as { onkeydown: (e: { key: string }) => void }).onkeydown({ key: k })
const hash = (): string => (g.location as { hash: string }).hash

beforeEach(() => {
  saved = [g.document, g.location, g.localStorage, g.window, g.matchMedia]
  g.document = new FakeDocument(['app'])
  const store = new Map<string, string>()
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  g.window = { onkeydown: null, onhashchange: null }
  g.matchMedia = () => ({ matches: true })
})
afterEach(() => {
  ;[g.document, g.location, g.localStorage, g.window, g.matchMedia] = saved
})

describe('Harness · Stage', () => {
  test('screen 1 shows the sample tag, the count and the growth chart', () => {
    const root = renderAt('#harness/stage?sample=1')
    const slide = byClass(root, 'tm-stage-slide')[0]
    expect(slide.attributes.role).toBe('region')
    expect(slide.attributes['aria-roledescription']).toBe('slide')
    expect(slide.attributes['aria-label']).toStartWith('1 of 4: Round 9: 61% of unseen tasks finished')
    expect(byClass(root, 'tm-stage-count')[0].textContent).toBe('1 / 4')
    expect(byClass(root, 'tm-harness-tag')[0].textContent).toBe('Sample data · Example agent with a small model')
    expect(byClass(root, 'tm-hgchart').length).toBe(1)
    expect(byClass(root, 'tm-stage-keys')[0].textContent).toBe('← → to move · Esc to leave')
    expect(byClass(root, 'tm-stage-sr')[0].textContent).toContain('1 of 4')
  })

  test('pins on the stage do not leave the screen', () => {
    const root = renderAt('#harness/stage?sample=1')
    expect(byClass(root, 'tm-hgchart-pinwrap').every((p) => p.attributes.href === undefined)).toBe(true)
  })

  test('screen 2: three gaps ranked, observed ones say "seen in", never "lost"', () => {
    const root = renderAt('#harness/stage/2?sample=1')
    expect(byClass(root, 'tm-stage-count')[0].textContent).toBe('2 / 4')
    const rows = byClass(root, 'tm-stage-gap')
    expect(rows.length).toBe(3)
    expect(byClass(rows[0], 'tm-stage-gap-name')[0].textContent).toBe('Edit left a file that does not parse')
    expect(byClass(rows[0], 'tm-stage-gap-count')[0].textContent).toBe('seen in 16 tasks, 14 lost')
    expect(byClass(rows[1], 'tm-stage-gap-count')[0].textContent).toBe('seen in 12 tasks, 9 lost')
    expect(byClass(rows[2], 'tm-stage-gap-name')[0].textContent).toBe('Did not read the file before editing')
    expect(byClass(rows[2], 'tm-stage-gap-count')[0].textContent).toBe('seen in 11 tasks')
    expect(rows[2].textContent).toContain('seen in logs')
    expect(rows[2].textContent).not.toContain('lost')
  })

  test('screen 3: the fix with the largest gain, its code in the terminal, before and after', () => {
    const root = renderAt('#harness/stage/3?sample=1')
    const term = byClass(root, 'tm-term')[0]
    expect(term.textContent).toContain('class SafeEdit implements Guard')
    expect(byClass(root, 'tm-stage-h')[0].textContent).toBe('Safe edit tool')
    expect(byClass(root, 'tm-stage-gain')[0].textContent).toBe('31% → 47%')
  })

  test('screen 3 without a proven fix says so instead of inventing one', () => {
    const d = HarnessSample.data()
    d.fixes = d.fixes.map((f) => ({ ...f, status: 'proposed' as const }))
    const root = renderAt('#harness/stage/3?sample=1', d)
    expect(byClass(root, 'tm-stage-h')[0].textContent).toBe('No fix has proven itself yet.')
    expect(byClass(root, 'tm-term').length).toBe(0)
  })

  test('screen 4: bare agent against today, very large', () => {
    const root = renderAt('#harness/stage/4?sample=1')
    expect(byClass(root, 'tm-stage-big-n').map((n) => n.textContent)).toEqual(['18%', '61%'])
    expect(byClass(root, 'tm-stage-h')[0].textContent).toBe('43 points more unseen tasks finished.')
  })

  test('screen 4 without a baseline shows today only', () => {
    const d = HarnessSample.data()
    d.baseline = null
    const root = renderAt('#harness/stage/4?sample=1', d)
    expect(byClass(root, 'tm-stage-big-n').map((n) => n.textContent)).toEqual(['61%'])
    expect(byClass(root, 'tm-stage-sub')[0].textContent).toContain('No run of the agent without fixes yet')
  })

  test('the screen number is clamped and read from the route', () => {
    expect(byClass(renderAt('#harness/stage/9?sample=1'), 'tm-stage-count')[0].textContent).toBe('4 / 4')
    expect(byClass(renderAt('#harness/stage/x?sample=1'), 'tm-stage-count')[0].textContent).toBe('1 / 4')
  })

  test('arrow keys, space and home move; escape leaves; the query stays', () => {
    renderAt('#harness/stage?sample=1')
    key('ArrowRight')
    expect(hash()).toBe('#problems/stage/2?sample=1')
    key(' ')
    expect(hash()).toBe('#problems/stage/3?sample=1')
    key('ArrowLeft')
    expect(hash()).toBe('#problems/stage/2?sample=1')
    key('ArrowRight'); key('ArrowRight')
    expect(hash()).toBe('#problems/stage/4?sample=1')
    key('ArrowRight')
    expect(hash()).toBe('#problems/stage/4?sample=1')
    key('Home')
    expect(hash()).toBe('#problems/stage/1?sample=1')
    key('Escape')
    expect(hash()).toBe('#problems/growth?sample=1')
  })

  test('no harness data: the empty state with a sample link and no slide', () => {
    const root = renderAt('#harness/stage')
    expect(byClass(root, 'tm-empty-state').length).toBe(1)
    expect(all(root, (n) => String(n.attributes.href ?? '').includes('?sample=1')).length).toBe(1)
    expect(byClass(root, 'tm-stage-slide').length).toBe(0)
  })
})
