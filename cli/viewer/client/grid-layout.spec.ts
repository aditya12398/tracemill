import { describe, expect, test } from 'bun:test'

import { GridLayout } from './grid-layout'
import type { Layout, Placed } from './spine-layout'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

function node(id: string, count: number, position: number): GraphNode {
  return {
    id,
    label: id,
    group: id,
    count,
    traces: count,
    meanMs: 0,
    position,
    tokens: 0,
    tokensOut: 0,
    flagged: [],
    failed: 0,
    loops: 0,
    idleWaits: 0,
    intents: [],
    intentEvents: [],
  }
}

function edge(from: string, to: string, count: number): GraphEdge {
  return { from, to, count, meanMs: 1000 }
}

function graphOf(nodes: GraphNode[], edges: GraphEdge[]): Graph {
  return { nodes, edges, traceCount: 1 }
}

/** n0 -> n1 -> ... with ascending positions */
function line(k: number): Graph {
  const nodes = Array.from({ length: k }, (_, i) => node(`n${i}`, 10, i / k))
  const edges = Array.from({ length: k - 1 }, (_, i) => edge(`n${i}`, `n${i + 1}`, 10))
  return graphOf(nodes, edges)
}

function at(layout: Layout, id: string): Placed {
  const p = layout.nodes.find((n) => n.id === id)
  if (!p) throw new Error(`no node ${id}`)
  return p
}

function overlaps(a: Placed, b: Placed): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function inBounds(layout: Layout): void {
  for (let i = 0; i < layout.nodes.length; i++) {
    const a = layout.nodes[i]
    expect(a.x).toBeGreaterThanOrEqual(0)
    expect(a.y).toBeGreaterThanOrEqual(0)
    expect(a.x + a.w).toBeLessThanOrEqual(layout.width)
    expect(a.y + a.h).toBeLessThanOrEqual(layout.height)
    for (let j = i + 1; j < layout.nodes.length; j++) expect(overlaps(a, layout.nodes[j])).toBe(false)
  }
}

describe('grid placement', () => {
  test('nodes fill columns top to bottom in position, then count, then id order', () => {
    const g = graphOf([node('a', 3, 0.5), node('b', 10, 0.1), node('c', 5, 0.1), node('d', 1, 0.9), node('e', 1, 0.95)], [])
    const layout = GridLayout.place(g, { rows: 4, selected: null })
    expect(at(layout, 'b').x).toBe(150 - 105)
    expect(at(layout, 'b').y).toBe(90)
    expect(at(layout, 'c').y).toBe(200)
    expect(at(layout, 'a').y).toBe(310)
    expect(at(layout, 'd').y).toBe(420)
    expect(at(layout, 'e').x).toBe(430 - 105)
    expect(at(layout, 'e').y).toBe(90)
  })

  test('column centres are 150 + 280 k, boxes 210 by 56 from y 90 at pitch 110', () => {
    const layout = GridLayout.place(line(10), { rows: 4, selected: null })
    expect(at(layout, 'n0').x).toBe(45)
    expect(at(layout, 'n4').x).toBe(325)
    expect(at(layout, 'n8').x).toBe(605)
    expect(at(layout, 'n3').y).toBe(90 + 3 * 110)
    expect(at(layout, 'n0').w).toBe(210)
    expect(at(layout, 'n0').h).toBe(56)
  })

  test('rows clamp to 4 through 9', () => {
    expect(at(GridLayout.place(line(10), { rows: 2, selected: null }), 'n3').y).toBe(90 + 3 * 110)
    expect(at(GridLayout.place(line(10), { rows: 20, selected: null }), 'n8').y).toBe(90 + 8 * 110)
    expect(at(GridLayout.place(line(10), { rows: 20, selected: null }), 'n8').x).toBe(45)
  })

  test('height is rows used x 110 + 130, width is the last column right edge + 60', () => {
    const layout = GridLayout.place(line(5), { rows: 4, selected: null })
    expect(layout.height).toBe(4 * 110 + 130)
    expect(layout.width).toBe(430 + 105 + 60)
    expect(layout.columns).toBe(2)
  })

  test('fewer nodes than rows: height uses the node count', () => {
    const layout = GridLayout.place(line(2), { rows: 6, selected: null })
    expect(layout.height).toBe(2 * 110 + 130)
  })

  test('start dot above the first node, end dot below the last node of the last column', () => {
    const layout = GridLayout.place(line(5), { rows: 4, selected: null })
    expect(layout.start).toEqual({ x: 150, y: 90 - 22 })
    expect(layout.end).toEqual({ x: 430, y: 90 + 56 + 22 })
  })

  test('one node: one column, no edges', () => {
    const layout = GridLayout.place(graphOf([node('a', 1, 0)], []), { rows: 4, selected: null })
    expect(layout.nodes.length).toBe(1)
    expect(layout.edges).toEqual([])
    expect(layout.columns).toBe(1)
  })

  test('5, 13, 24 and 64 nodes: every node inside the bounds, no two boxes overlap', () => {
    for (const k of [5, 13, 24, 64]) {
      const layout = GridLayout.place(line(k), { rows: 4, selected: null })
      expect(layout.nodes.length).toBe(k)
      inBounds(layout)
    }
  })
})

describe('grid edges', () => {
  test('an adjacent same-column edge is a vertical line between facing sides', () => {
    const layout = GridLayout.place(line(2), { rows: 4, selected: null })
    expect(layout.edges.length).toBe(1)
    expect(layout.edges[0].path).toBe('M 150 146 L 150 200')
    expect(layout.edges[0].arc).toBe(false)
  })

  test('a same-column edge to a non-adjacent node is a straight line offset 14 px left', () => {
    const g = graphOf([node('a', 10, 0), node('b', 10, 0.3), node('c', 10, 0.6)], [edge('a', 'c', 10)])
    const layout = GridLayout.place(g, { rows: 4, selected: null })
    expect(layout.edges[0].path).toBe('M 136 146 L 136 310')
  })

  test('a cross-column edge is an S-curve from the source right side to the target left side, arrow at the target', () => {
    const g = graphOf([node('a', 10, 0), node('b', 10, 0.1), node('c', 10, 0.2), node('d', 10, 0.3), node('e', 10, 0.4)], [edge('d', 'e', 10)])
    const e = GridLayout.place(g, { rows: 4, selected: null }).edges[0]
    expect(e.path.startsWith('M 255 448 ')).toBe(true)
    expect(e.path.endsWith(' 325 118')).toBe(true)
  })

  test('a cross-column edge to the left leaves from the source left side', () => {
    const g = graphOf([node('a', 10, 0), node('b', 10, 0.1), node('c', 10, 0.2), node('d', 10, 0.3), node('e', 10, 0.4)], [edge('e', 'a', 10)])
    const e = GridLayout.place(g, { rows: 4, selected: null }).edges[0]
    expect(e.path.startsWith('M 325 118 ')).toBe(true)
  })

  test('only flow and selected edges carry a label; base edges do not', () => {
    const g = graphOf([node('a', 10, 0), node('b', 10, 0.2), node('c', 10, 0.4)], [edge('a', 'b', 10), edge('a', 'c', 3)])
    const layout = GridLayout.place(g, { rows: 4, selected: null })
    const ab = layout.edges.find((e) => e.from === 'a' && e.to === 'b')!
    const ac = layout.edges.find((e) => e.from === 'a' && e.to === 'c')!
    expect(ab.kind).toBe('flow')
    expect(ab.label).toBe(true)
    expect(ac.kind).toBe('base')
    expect(ac.label).toBe(false)
  })

  test('a label whose box overlaps an earlier label is dropped', () => {
    const kept = GridLayout.keepLabels([
      { key: 'first', x: 100, y: 100, text: '10 · 1 s' },
      { key: 'second', x: 102, y: 101, text: '9 · 1 s' },
      { key: 'far', x: 400, y: 100, text: '8 · 1 s' },
    ])
    expect([...kept].sort()).toEqual(['far', 'first'])
  })

  test('a selected node: 12 edges are highlighted, every highlighted edge touches it', () => {
    const ids = ['h', ...Array.from({ length: 8 }, (_, i) => `o${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `i${i + 1}`)]
    const nodes = ids.map((id, i) => node(id, 10, i / ids.length))
    const edges = [
      ...Array.from({ length: 8 }, (_, i) => edge('h', `o${i + 1}`, i + 1)),
      ...Array.from({ length: 8 }, (_, i) => edge(`i${i + 1}`, 'h', i + 1)),
    ]
    const layout = GridLayout.place(graphOf(nodes, edges), { rows: 9, selected: 'h' })
    expect(layout.edges.filter((e) => e.kind === 'selected').length).toBe(12)
    for (const e of layout.edges.filter((x) => x.kind === 'selected')) expect(e.from === 'h' || e.to === 'h').toBe(true)
  })
})

describe('grid fit at 24 nodes', () => {
  test('24 nodes at pane 1010 x 700 keep the viewBox scale at 0.75 or more', () => {
    const layout = GridLayout.place(line(24), GridLayout.fit(24, { w: 1010, h: 700 }))
    expect(GridLayout.scale(layout, { w: 1010, h: 700 })).toBeGreaterThanOrEqual(0.75)
  })
})
