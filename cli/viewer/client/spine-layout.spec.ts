import { describe, expect, test } from 'bun:test'

import { SpineLayout, type Placed } from './spine-layout'
import { GraphView } from './graph-view'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

function node(id: string, count: number, position: number, failed = 0): GraphNode {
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
    failed,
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

function at(placed: Placed[], id: string): Placed {
  const p = placed.find((n) => n.id === id)
  if (!p) throw new Error(`no node ${id}`)
  return p
}

// nine nodes in a row, each step seen 5 times, positions increasing
const chain = graphOf(
  Array.from({ length: 9 }, (_, i) => node(`N${i}`, 5, i / 10)),
  Array.from({ length: 8 }, (_, i) => edge(`N${i}`, `N${i + 1}`, 5)),
)

describe('spine layout', () => {
  test('(a) a 9-node chain sits on one vertical spine with a 76 px pitch', () => {
    const { nodes } = SpineLayout.place(chain, { maxSpine: 12 })
    const xs = new Set(nodes.map((n) => n.x))
    expect(xs.size).toBe(1)
    const ys = nodes.map((n) => n.y).sort((a, b) => a - b)
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBe(76)
    expect(at(nodes, 'N0').y).toBeLessThan(at(nodes, 'N8').y)
  })

  test('(b) a branch node sits right of its predecessor on the same row', () => {
    const g = graphOf(
      [node('A', 5, 0), node('B', 5, 0.3), node('C', 5, 0.6), node('X', 1, 0.4)],
      [edge('A', 'B', 5), edge('B', 'C', 5), edge('A', 'X', 1)],
    )
    const { nodes } = SpineLayout.place(g, { maxSpine: 12 })
    const a = at(nodes, 'A')
    const x = at(nodes, 'X')
    expect(x.x).toBeGreaterThan(a.x)
    expect(x.y).toBe(a.y)
  })

  test('(c) the strongest back edge of a node becomes a left-side loop and no edge crosses more than 2 rows', () => {
    const g = graphOf(
      ['A', 'B', 'C', 'D', 'E'].map((id, i) => node(id, 5, i / 10)),
      [
        edge('A', 'B', 5), edge('B', 'C', 5), edge('C', 'D', 5), edge('D', 'E', 5),
        edge('E', 'C', 3),
        edge('E', 'A', 1),
      ],
    )
    const { nodes, edges } = SpineLayout.place(g, { maxSpine: 12 })
    const rows = (id: string): number => at(nodes, id).y / 100
    for (const e of edges) expect(Math.abs(rows(e.from) - rows(e.to))).toBeLessThanOrEqual(2)
    const back = edges.filter((e) => e.from === 'E' && (e.to === 'C' || e.to === 'A'))
    expect(back.map((e) => e.to)).toEqual(['C'])
    expect(back[0].path).toContain('190')
  })

  test('(d) with no cap all 40 nodes are placed', () => {
    const many = graphOf(
      Array.from({ length: 40 }, (_, i) => node(`N${i}`, 40 - i, i / 40)),
      Array.from({ length: 39 }, (_, i) => edge(`N${i}`, `N${i + 1}`, 1)),
    )
    expect(SpineLayout.place(many, { maxSpine: Infinity }).nodes.length).toBe(40)
  })

  test('node boxes are 150 x 44 and never overlap; height covers every box', () => {
    const { nodes, height } = SpineLayout.place(chain, { maxSpine: 12 })
    for (const n of nodes) {
      expect(n.w).toBe(150)
      expect(n.h).toBe(44)
      expect(height).toBeGreaterThanOrEqual(n.y + n.h)
    }
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const p = nodes[i]
        const q = nodes[j]
        const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y
        expect(apart).toBe(true)
      }
    }
  })

  test('a self-loop is kept as an edge', () => {
    const g = graphOf([node('A', 5, 0), node('B', 5, 0.5)], [edge('A', 'B', 5), edge('B', 'B', 2)])
    const { edges } = SpineLayout.place(g, { maxSpine: 12 })
    expect(edges.find((e) => e.from === 'B' && e.to === 'B')).toBeDefined()
  })
})
