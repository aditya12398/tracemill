import { describe, expect, test } from 'bun:test'

import { GridLayout } from './grid-layout'
import type { Graph, GraphNode } from '../../../hooks/process/analysis/flow-graph'

const node = (i: number): GraphNode => ({ id: `N${i}`, label: `N${i}`, group: `N${i}`, count: 10, traces: 1, failed: 0, loops: 0, meanMs: 0, position: i } as unknown as GraphNode)
const graph = (n: number): Graph => ({ nodes: Array.from({ length: n }, (_, i) => node(i)), edges: [], traceCount: 1 })

describe('the folded graph fills the pane', () => {
  test('a wide pane spreads the columns so the drawing spans the pane width', () => {
    for (const [count, pane] of [[12, { w: 1000, h: 780 }], [13, { w: 1400, h: 700 }], [24, { w: 1900, h: 800 }], [5, { w: 1200, h: 800 }]] as const) {
      const opts = GridLayout.fit(count, pane)
      const layout = GridLayout.place(graph(count), opts)
      const used = layout.width * GridLayout.scale(layout, pane)
      expect(used).toBeGreaterThan(pane.w * 0.97)
      expect(used).toBeLessThanOrEqual(pane.w * 1.001)
    }
  })

  test('the spread never shrinks the gap below the default and is capped', () => {
    const tight = GridLayout.fit(40, { w: 600, h: 900 })
    expect(tight.gap).toBeGreaterThanOrEqual(70)
    const huge = GridLayout.fit(5, { w: 6000, h: 600 })
    expect(huge.gap).toBeLessThanOrEqual(400)
  })

  test('a pane limited by width keeps the default gap', () => {
    const narrow = GridLayout.fit(24, { w: 500, h: 1200 })
    expect(narrow.gap).toBe(70)
  })
})
