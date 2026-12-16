import { describe, expect, test } from 'bun:test'

import { FlowEdges } from './flow-edges'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

function node(id: string, count = 10): GraphNode {
  return {
    id,
    label: id,
    group: id,
    count,
    traces: count,
    meanMs: 0,
    position: 0.5,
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

function graphOf(ids: string[], edges: GraphEdge[]): Graph {
  return { nodes: ids.map((id) => node(id)), edges, traceCount: 1 }
}

describe('flow edges', () => {
  test('each node keeps its strongest outgoing non-self edge; a tie goes to the higher count, then the id', () => {
    const g = graphOf(['a', 'b', 'c', 'd'], [edge('a', 'c', 5), edge('a', 'b', 5), edge('b', 'd', 2), edge('b', 'b', 99)])
    const flow = FlowEdges.flow(g).map((e) => `${e.from}>${e.to}`).sort()
    expect(flow).toEqual(['a>b', 'b>d'])
  })

  test('a node with no outgoing edge has no flow edge', () => {
    const g = graphOf(['a', 'b'], [edge('a', 'b', 3)])
    expect(FlowEdges.flow(g).map((e) => `${e.from}>${e.to}`)).toEqual(['a>b'])
  })

  test('the 25% rule adds every edge at least a quarter of the largest non-self count', () => {
    const g = graphOf(['a', 'b', 'c', 'd', 'e'], [edge('a', 'b', 100), edge('c', 'd', 25), edge('c', 'e', 24)])
    const picked = FlowEdges.pick(g, null).edges.map((e) => `${e.from}>${e.to}`).sort()
    expect(picked).toEqual(['a>b', 'c>d'])
  })

  test('the drawn set is capped at 1.5 x node count, flow edges first', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `n${i}`)
    const edges = ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => edge(a, b, 10)))
    const picked = FlowEdges.pick({ nodes: ids.map((id) => node(id)), edges, traceCount: 1 }, null)
    expect(picked.edges.length).toBe(15)
    expect(picked.flow.size).toBe(10)
  })

  test('a selected node adds its 6 strongest incoming and 6 strongest outgoing edges as highlighted', () => {
    const ids = ['h', ...Array.from({ length: 8 }, (_, i) => `o${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `i${i + 1}`)]
    const edges = [
      ...Array.from({ length: 8 }, (_, i) => edge('h', `o${i + 1}`, i + 1)),
      ...Array.from({ length: 8 }, (_, i) => edge(`i${i + 1}`, 'h', i + 1)),
    ]
    const picked = FlowEdges.pick(graphOf(ids, edges), 'h')
    expect(picked.highlighted.size).toBe(12)
    const out = [...picked.highlighted].filter((k) => k.startsWith('h\n')).sort()
    expect(out.length).toBe(6)
    expect(out).toContain('h\no8')
    expect(out).not.toContain('h\no1')
    const inc = [...picked.highlighted].filter((k) => k.endsWith('\nh')).sort()
    expect(inc.length).toBe(6)
    expect(inc).toContain('i8\nh')
    expect(inc).not.toContain('i1\nh')
  })

  test('with nothing selected nothing is highlighted', () => {
    const picked = FlowEdges.pick(graphOf(['a', 'b'], [edge('a', 'b', 4)]), null)
    expect(picked.highlighted.size).toBe(0)
  })

  test('chain links: an edge is a chain link only when it is the strongest out of its source and the strongest in of its target', () => {
    const g = graphOf(['p', 'x', 'y', 'q'], [edge('p', 'x', 10), edge('p', 'y', 9), edge('q', 'x', 20), edge('y', 'q', 8)])
    const links = FlowEdges.chainLinks(g).map((e) => `${e.from}>${e.to}`).sort()
    // p>x is not: x's strongest in is q>x. p>y is not: p's strongest out is p>x. q>x and y>q are.
    expect(links).toEqual(['q>x', 'y>q'])
  })
})
