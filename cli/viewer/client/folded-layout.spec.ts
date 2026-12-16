import { describe, expect, test } from 'bun:test'

import { SpineLayout, type Layout, type Placed } from './spine-layout'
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
  return { from, to, count, meanMs: 0 }
}

function graphOf(nodes: GraphNode[], edges: GraphEdge[]): Graph {
  return { nodes, edges, traceCount: 1 }
}

/** n0 -> n1 -> ... -> n(k-1), positions ascending */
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

describe('SpineLayout.place folded (grid)', () => {
  const layout = SpineLayout.place(line(10), { maxSpine: Infinity, rows: 4, folded: true })

  test('a 10-node chain fills 3 columns at x centres 150, 430, 710', () => {
    expect(layout.columns).toBe(3)
    expect(at(layout, 'n0').x).toBe(150 - 105)
    expect(at(layout, 'n4').x).toBe(430 - 105)
    expect(at(layout, 'n8').x).toBe(710 - 105)
  })

  test('4, 4 and 2 nodes per column at pitch 110 from y 90', () => {
    const ys = (ids: string[]): number[] => ids.map((id) => at(layout, id).y)
    expect(ys(['n0', 'n1', 'n2', 'n3'])).toEqual([90, 200, 310, 420])
    expect(ys(['n4', 'n5', 'n6', 'n7'])).toEqual([90, 200, 310, 420])
    expect(ys(['n8', 'n9'])).toEqual([90, 200])
  })

  test('node boxes are 210 by 56', () => {
    const n = at(layout, 'n0')
    expect(n.w).toBe(210)
    expect(n.h).toBe(56)
  })

  test('no wrap stubs: columns read left to right', () => {
    expect(layout.wraps).toEqual([])
  })

  test('no overlapping boxes and everything inside width and height', () => {
    for (let i = 0; i < layout.nodes.length; i++) {
      const a = layout.nodes[i]
      expect(a.x).toBeGreaterThanOrEqual(0)
      expect(a.x + a.w).toBeLessThanOrEqual(layout.width)
      expect(a.y + a.h).toBeLessThanOrEqual(layout.height)
      for (let j = i + 1; j < layout.nodes.length; j++) expect(overlaps(a, layout.nodes[j])).toBe(false)
    }
  })

  test('no loop-kind edges: loops are a badge in folded layout', () => {
    const back = graphOf(line(3).nodes, [...line(3).edges, edge('n2', 'n0', 5)])
    const l = SpineLayout.place(back, { maxSpine: Infinity, rows: 4, folded: true })
    expect(l.edges.some((e) => e.kind === 'loop')).toBe(false)
  })

  test('rows below 4 clamp to 4', () => {
    const low = SpineLayout.place(line(10), { maxSpine: Infinity, rows: 2, folded: true })
    expect(low.columns).toBe(3)
    expect(at(low, 'n3').y).toBe(420)
  })

  test('a spine exactly rows long is one column', () => {
    const l = SpineLayout.place(line(4), { maxSpine: Infinity, rows: 4, folded: true })
    expect(l.columns).toBe(1)
    expect(l.wraps).toEqual([])
  })

  test('one node: one column', () => {
    const l = SpineLayout.place(graphOf([node('a', 1, 0)], []), { maxSpine: Infinity, rows: 4, folded: true })
    expect(l.columns).toBe(1)
    expect(l.nodes.length).toBe(1)
  })
})

describe('SpineLayout.place without folded', () => {
  test('keeps the previous geometry for a 3-node line', () => {
    const layout = SpineLayout.place(line(3), { maxSpine: Infinity })
    expect(layout.nodes).toEqual([
      { id: 'n0', x: 375, y: 60, w: 150, h: 44 },
      { id: 'n1', x: 375, y: 136, w: 150, h: 44 },
      { id: 'n2', x: 375, y: 212, w: 150, h: 44 },
    ])
    expect(layout.edges.map((e) => [e.from, e.to, e.kind, e.path])).toEqual([
      ['n0', 'n1', 'spine', 'M 450 104 L 450 136'],
      ['n1', 'n2', 'spine', 'M 450 180 L 450 212'],
    ])
    expect(layout.width).toBe(545)
    expect(layout.height).toBe(212 + 44 + 40)
  })

  test('folded false is the same as no option', () => {
    const a = SpineLayout.place(line(12), { maxSpine: Infinity })
    const b = SpineLayout.place(line(12), { maxSpine: Infinity, folded: false, rows: 4 })
    expect(b.nodes).toEqual(a.nodes)
    expect(b.edges).toEqual(a.edges)
    expect(b.wraps).toEqual([])
  })
})

/** a spine of `k` nodes; every 5th node has a side branch and every 10th a second one, all linked back to the spine */
function branchy(k: number): Graph {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  for (let i = 0; i < k; i++) {
    nodes.push(node(`s${i}`, 10, i / k))
    if (i + 1 < k) edges.push(edge(`s${i}`, `s${i + 1}`, 10))
    if (i % 5 === 2 && i + 1 < k) {
      nodes.push(node(`b${i}`, 10, (i + 0.5) / k))
      edges.push(edge(`s${i}`, `b${i}`, 10), edge(`b${i}`, `s${i + 1}`, 10))
    }
    if (i % 10 === 4 && i + 1 < k) {
      nodes.push(node(`c${i}`, 10, (i + 0.25) / k))
      edges.push(edge(`s${i}`, `c${i}`, 10), edge(`c${i}`, `s${i + 1}`, 10))
    }
  }
  return graphOf(nodes, edges)
}

describe('folded layout bounds on a large branchy graph', () => {
  const graph = branchy(64)
  const layout = SpineLayout.place(graph, { maxSpine: Infinity, rows: 4, folded: true })

  test('60+ nodes wrap into columns, every node is placed once', () => {
    expect(graph.nodes.length).toBeGreaterThanOrEqual(60)
    expect(layout.columns).toBeGreaterThan(1)
    expect(layout.nodes.length).toBe(graph.nodes.length)
  })

  test('every node is inside the width and height, and no two boxes overlap', () => {
    for (let i = 0; i < layout.nodes.length; i++) {
      const a = layout.nodes[i]
      expect(a.x).toBeGreaterThanOrEqual(0)
      expect(a.x + a.w).toBeLessThanOrEqual(layout.width)
      expect(a.y + a.h).toBeLessThanOrEqual(layout.height)
      for (let j = i + 1; j < layout.nodes.length; j++) expect(overlaps(a, layout.nodes[j])).toBe(false)
    }
  })

  test('the graph fits rows x 110 + 130 in height', () => {
    expect(layout.height).toBeLessThanOrEqual(4 * 110 + 130)
  })
})
