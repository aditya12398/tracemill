import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { MiniRadarSvg, type RadarPoint } from './mini-radar-svg'

const g = globalThis as { document?: unknown }
let savedDoc: unknown

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]

beforeEach(() => {
  savedDoc = g.document
  g.document = new FakeDocument([])
})

afterEach(() => {
  g.document = savedDoc
})

const SIX_AXES: RadarPoint[] = [
  { axis: 'success', label: 'Success', value: 81, usual: 75 },
  { axis: 'reliability', label: 'Reliability', value: 64, usual: 60 },
  { axis: 'focus', label: 'Focus', value: 54, usual: 66 },
  { axis: 'efficiency', label: 'Efficiency', value: 77, usual: 70 },
  { axis: 'autonomy', label: 'Autonomy', value: null, usual: null },
  { axis: 'quality', label: 'Quality', value: 83, usual: 80 },
]

describe('MiniRadarSvg', () => {
  test('renders 6 axes, dashed usual polygon, solid current polygon, and hollow dot for null axis', () => {
    const svg = MiniRadarSvg.render(SIX_AXES, 240) as unknown as FakeNode
    expect(svg.nodeName).toBe('svg')
    expect(svg.attributes.role).toBe('img')
    expect(svg.attributes['aria-label']).toContain('Autonomy not enough data yet')

    const labels = all(svg, (n) => n.nodeName === 'text').map((n) => n.textContent)
    expect(labels).toEqual(['Success', 'Reliability', 'Focus', 'Efficiency', 'Autonomy', 'Quality'])

    const polys = all(svg, (n) => n.nodeName === 'polygon')
    // 4 grid rings + 1 dashed usual + 1 solid current
    expect(polys).toHaveLength(6)
    expect(polys.some((p) => p.attributes['stroke-dasharray'] === '4 3')).toBe(true)
    expect(polys.some((p) => p.attributes.fill === 'var(--accent)')).toBe(true)

    const dots = all(svg, (n) => n.nodeName === 'circle')
    expect(dots).toHaveLength(6)
    expect(dots[4].attributes.fill).toBe('var(--page)')
    expect(dots[4].attributes.stroke).toBe('var(--muted)')
  })

  test('handles all-null axes without crashing or drawing data polygons', () => {
    const nullAxes = SIX_AXES.map((a) => ({ ...a, value: null, usual: null }))
    const svg = MiniRadarSvg.render(nullAxes) as unknown as FakeNode
    const polys = all(svg, (n) => n.nodeName === 'polygon')
    expect(polys).toHaveLength(4)
    expect(JSON.stringify(svg.attributes)).not.toContain('NaN')
  })

  test('renders hostile axis label strictly as textContent without injected elements', () => {
    const hostile = '<script>alert(1)</script><svg onload=alert(1)>'
    const axes: RadarPoint[] = [{ axis: 'success', label: hostile, value: 50, usual: null }, ...SIX_AXES.slice(1)]
    const svg = MiniRadarSvg.render(axes) as unknown as FakeNode
    expect(all(svg, (n) => n.nodeName.toLowerCase() === 'script')).toHaveLength(0)
    expect(all(svg, (n) => n.nodeName.toLowerCase() === 'svg')).toHaveLength(1)
    expect(all(svg, (n) => n.nodeName === 'text')[0].textContent).toBe(hostile)
  })

  test('labels sit outside the outer ring, so a dot at 100 never lies under its label', () => {
    const axes = [
      { axis: 'success', label: 'Success', value: 100, usual: null },
      { axis: 'reliability', label: 'Reliability', value: 100, usual: null },
      { axis: 'focus', label: 'Focus', value: 100, usual: null },
      { axis: 'efficiency', label: 'Efficiency', value: 100, usual: null },
      { axis: 'autonomy', label: 'Autonomy', value: 100, usual: null },
      { axis: 'quality', label: 'Quality', value: 100, usual: null },
    ] as unknown as Parameters<typeof MiniRadarSvg.render>[0]
    const svg = MiniRadarSvg.render(axes, 320) as unknown as FakeNode
    const walk = (n: FakeNode, f: (m: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => { if (f(n)) out.push(n); n.children.forEach((c) => walk(c, f, out)); return out }
    const dots = walk(svg, (n) => n.nodeName === 'circle' && String(n.attributes.class ?? '').includes('tm-radar-dot'))
    const texts = walk(svg, (n) => n.nodeName === 'text' && ['Success', 'Reliability', 'Focus', 'Efficiency', 'Autonomy', 'Quality'].includes(n.textContent))
    expect(texts).toHaveLength(6)
    texts.forEach((t, i) => {
      const d = dots[i]
      const dist = Math.hypot(Number(t.attributes.x) - Number(d.attributes.cx), Number(t.attributes.y) - Number(d.attributes.cy))
      expect(dist).toBeGreaterThanOrEqual(12)
      if (t.attributes['text-anchor'] === 'start') expect(Number(t.attributes.x)).toBeGreaterThan(Number(d.attributes.cx))
      if (t.attributes['text-anchor'] === 'end') expect(Number(t.attributes.x)).toBeLessThan(Number(d.attributes.cx))
    })
  })
})
