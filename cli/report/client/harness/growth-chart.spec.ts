import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { GrowthChart } from './growth-chart'
import { HarnessSample } from './harness-sample'
import type { HarnessData } from './harness-data'

const g = globalThis as Record<string, unknown>
let saved: [unknown, unknown]

beforeEach(() => {
  saved = [g.document, g.matchMedia]
  g.document = new FakeDocument([])
  g.matchMedia = () => ({ matches: true })
})
afterEach(() => {
  ;[g.document, g.matchMedia] = saved
})

function all(n: FakeNode, pred: (x: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (pred(n)) out.push(n)
  for (const c of n.children) all(c, pred, out)
  return out
}
const cls = (n: FakeNode, c: string): boolean => String(n.attributes.class ?? '').split(/\s+/).includes(c)
const byClass = (n: FakeNode, c: string): FakeNode[] => all(n, (x) => cls(x, c))
const draw = (d: HarnessData, opts = {}): FakeNode => GrowthChart.render({ data: d, sample: true }, opts) as unknown as FakeNode

describe('GrowthChart', () => {
  test('one svg, viewBox 1376 x 470, described for screen readers', () => {
    const root = draw(HarnessSample.data())
    const svg = byClass(root, 'tm-hgchart-svg')[0]
    expect(svg.attributes.viewBox).toBe('0 0 1376 470')
    expect(svg.attributes.role).toBe('img')
    expect(svg.attributes['aria-label']).toContain('18% at round 0, 61% at round 9')
  })

  test('the line is 3 px accent, the band is accent at 20% and the end dot is 16 px wide', () => {
    const root = draw(HarnessSample.data())
    const line = byClass(root, 'tm-hgchart-line')[0]
    expect(line.attributes.stroke).toBe('var(--accent)')
    expect(line.attributes['stroke-width']).toBe('3')
    const band = byClass(root, 'tm-hgchart-band')[0]
    expect(band.attributes['fill-opacity']).toBe('0.2')
    expect(byClass(root, 'tm-hgchart-end')[0].attributes.r).toBe('8')
    expect(byClass(root, 'tm-hgchart-value')[0].textContent).toBe('61%')
  })

  test('gridlines every 25%, round ticks 0..9 and the word round', () => {
    const root = draw(HarnessSample.data())
    expect(byClass(root, 'tm-hgchart-grid').length).toBe(5)
    const ticks = byClass(root, 'tm-hgchart-tick').map((t) => t.textContent)
    for (const t of ['0%', '25%', '50%', '75%', '100%', '0', '9', 'round']) expect(ticks).toContain(t)
  })

  test('baseline and by-hand lines are dashed and labelled; no baseline, no label and no line', () => {
    const d = HarnessSample.data()
    const labels = byClass(draw(d), 'tm-hgchart-reflabel').map((t) => t.textContent)
    expect(labels).toContain('agent with no fixes 18%')
    expect(labels).toContain('Built by hand 58%')
    expect(byClass(draw(d), 'tm-hgchart-ref').every((l) => l.attributes['stroke-dasharray'] !== undefined)).toBe(true)
    const none = draw({ ...d, baseline: null, byHand: null })
    expect(byClass(none, 'tm-hgchart-ref').length).toBe(0)
    expect(byClass(none, 'tm-hgchart-reflabel').length).toBe(0)
  })

  test('one pin per fix with an added round; removed fixes are hollow red rings with their own words', () => {
    const d = HarnessSample.data()
    const root = draw(d)
    expect(byClass(root, 'tm-hgchart-pinwrap').length).toBe(d.fixes.filter((f) => f.addedRound !== null).length)
    const hollow = byClass(root, 'hollow')
    expect(hollow.length).toBe(d.fixes.filter((f) => f.status === 'removed').length)
    for (const h of hollow) {
      expect(h.attributes.fill).toBe('none')
      expect(h.attributes.stroke).toBe('var(--bad)')
    }
    const subs = byClass(root, 'tm-hgchart-pin-sub').map((t) => t.textContent)
    expect(subs).toContain('removed in round 6')
    expect(subs).toContain('removed in round 9')
  })

  test('pin labels on the same row never run into each other', () => {
    const root = draw(HarnessSample.data())
    const labels = byClass(root, 'tm-hgchart-pin-label')
    const rows = new Map<string, Array<{ x: number; w: number }>>()
    for (const l of labels) {
      const row = rows.get(l.attributes.y) ?? []
      const w = Math.min(l.textContent.length, GrowthChart.LABEL_CHARS) * GrowthChart.CHAR_W
      row.push({ x: l.attributes['text-anchor'] === 'end' ? Number(l.attributes.x) - w : Number(l.attributes.x), w })
      rows.set(l.attributes.y, row)
    }
    expect(rows.size).toBeGreaterThan(1)
    for (const row of rows.values()) {
      row.sort((a, b) => a.x - b.x)
      row.forEach((p, i) => { if (i > 0) expect(row[i - 1].x + row[i - 1].w).toBeLessThanOrEqual(p.x) })
    }
  })

  test('a pin links to its fix and keeps the sample query; links can be switched off for the stage', () => {
    const root = draw(HarnessSample.data(), { query: { sample: '1' } })
    const hrefs = byClass(root, 'tm-hgchart-pinwrap').map((a) => a.attributes.href)
    expect(hrefs).toContain('#problems/mistakes/safe-edit?sample=1')
    const off = draw(HarnessSample.data(), { links: false })
    expect(byClass(off, 'tm-hgchart-pinwrap').every((p) => p.attributes.href === undefined)).toBe(true)
  })

  test('hovering or focusing a round shows its range and sample size', () => {
    const root = draw(HarnessSample.data())
    const hits = byClass(root, 'tm-hgchart-hit')
    expect(hits.length).toBe(10)
    const last = hits[9]
    expect(last.attributes['aria-label']).toBe('Round 9: 61% (55–67%), 12 tasks × 3 runs')
    const tip = byClass(root, 'tm-hgchart-tip')[0]
    expect(tip.attributes.hidden).toBe('')
    last.dispatch('mouseenter')
    expect(tip.attributes.hidden).toBeUndefined()
    expect(tip.textContent).toBe('Round 9: 61% (55–67%), 12 tasks × 3 runs')
    last.dispatch('mouseleave')
    expect(tip.attributes.hidden).toBe('')
  })

  test('a round without results leaves a gap in the line, never a zero', () => {
    const d = HarnessSample.data()
    d.rounds[4] = { ...d.rounds[4], finished: null }
    const root = draw(d)
    const path = byClass(root, 'tm-hgchart-line')[0].attributes.d
    expect(path.match(/M/g)?.length).toBe(2)
    expect(byClass(root, 'tm-hgchart-hit').length).toBe(9)
  })

  test('the full chart is in the DOM at rest; reduced motion leaves the final state', () => {
    const root = draw(HarnessSample.data())
    expect(byClass(root, 'tm-hgchart-line')[0].attributes['stroke-dashoffset']).toBe('0')
    expect(byClass(root, 'tm-hgchart-pinwrap').every((p) => p.attributes.opacity === undefined)).toBe(true)
  })

  test('the compact chart for the page: whole labels that do not collide, picked pin marked, no overlap', () => {
    const root = draw(HarnessSample.data(), { compact: true, picked: 'one-test', pinLink: (id: string) => `#x?fix=${id}` })
    expect(byClass(root, 'tm-hgchart-svg')[0].attributes.viewBox).toBe(`0 0 ${GrowthChart.COMPACT.width} ${GrowthChart.COMPACT.height}`)
    const labels = byClass(root, 'tm-hgchart-pin-label')
    expect(labels.map((l) => l.textContent).sort()).toEqual(HarnessSample.data().fixes.map((f) => f.title).sort())
    const boxes = labels.concat(byClass(root, 'tm-hgchart-pin-sub')).map((l) => {
      const w = l.textContent.length * GrowthChart.COMPACT.charW
      const x = l.attributes['text-anchor'] === 'end' ? Number(l.attributes.x) - w : Number(l.attributes.x)
      return { y: l.attributes.y, a: x, z: x + w }
    })
    for (const b of boxes) {
      expect(b.a).toBeGreaterThanOrEqual(0)
      expect(b.z).toBeLessThanOrEqual(GrowthChart.COMPACT.width)
      expect(boxes.filter((o) => o !== b && o.y === b.y && o.a < b.z && b.a < o.z)).toEqual([])
    }
    expect(byClass(root, 'tm-hgchart-reflabel').map((t) => t.textContent)).toEqual(['No fixes 18%', 'Built by hand 58%'])
    expect(byClass(root, 'tm-hgchart-pinwrap').find((p) => p.attributes['data-fix'] === 'one-test')!.attributes).toMatchObject({ 'aria-current': 'true', href: '#x?fix=one-test' })
  })

  test('a removed fix also holds the row below, where its second line sits', () => {
    const rows = GrowthChart.levels([
      { x: 100, fix: { title: 'Hint: read before editing' }, removed: true },
      { x: 100, fix: { title: 'Tool: run one test' } },
    ])
    expect(rows).toEqual([0, 2])
  })

  test('no pin stem strikes through another pin label, and labels are whole words', () => {
    const root = draw(HarnessSample.data())
    const labels = byClass(root, 'tm-hgchart-pin-label').concat(byClass(root, 'tm-hgchart-pin-sub'))
    const stems = byClass(root, 'tm-hgchart-stem')
    for (const st of stems) {
      const x = Number(st.attributes.x1), y1 = Number(st.attributes.y1), y2 = Number(st.attributes.y2)
      for (const l of labels) {
        const w = l.textContent.length * GrowthChart.CHAR_W
        const lx = l.attributes['text-anchor'] === 'end' ? Number(l.attributes.x) - w : Number(l.attributes.x), ly = Number(l.attributes.y)
        const crosses = x > lx - 2 && x < lx + w && ly - 10 > y1 && ly - 10 < y2
        expect(crosses ? `${l.textContent} struck at x=${x}` : '').toBe('')
      }
    }
    for (const l of byClass(root, 'tm-hgchart-pin-label')) expect(l.textContent.endsWith('…') ? /\w…$/.test(l.textContent) : true).toBe(true)
    expect(byClass(root, 'tm-hgchart-pin-label').some((l) => l.textContent === 'Workflow: bug report to failing test')).toBe(true)
  })
})
