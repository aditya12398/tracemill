import { describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

const node = (id: string): GraphNode => ({
  id, label: id, group: id, count: 1, traces: 1, meanMs: 0, position: 0, tokens: 0, tokensOut: 0, flagged: [],
  failed: 0, loops: 0, idleWaits: 0, intents: [], intentEvents: [],
})
const edge = (from: string, to: string, count: number): GraphEdge => ({ from, to, count, meanMs: 0 })
const graph = (edges: GraphEdge[]): Graph => ({
  nodes: [...new Set(edges.flatMap((e) => [e.from, e.to]))].map(node),
  edges,
  traceCount: 1,
})
const pairs = (g: Graph) => g.edges.map((e) => `${e.from}>${e.to}`)

describe('GraphView.prune', () => {
  test('self-loops do not set the scale', () => {
    // with 573 as the scale, 10% is 57.3 and the 40 and 30 edges would be dropped
    const g = graph([edge('A', 'A', 573), edge('A', 'B', 40), edge('B', 'C', 30)])
    expect(pairs(GraphView.prune(g, 0.1))).toEqual(['A>A', 'A>B', 'B>C'])
  })

  test('non-self edges below the share of the largest non-self edge are dropped', () => {
    // A>C (2) is below 10% of 40 and is neither A's strongest outgoing nor C's strongest incoming
    const g = graph([edge('A', 'A', 573), edge('A', 'B', 40), edge('B', 'C', 30), edge('A', 'C', 2)])
    expect(pairs(GraphView.prune(g, 0.1))).toEqual(['A>A', 'A>B', 'B>C'])
  })

  test('self-loops are kept at any share', () => {
    const g = graph([edge('A', 'A', 3), edge('A', 'B', 40)])
    expect(pairs(GraphView.prune(g, 1))).toEqual(['A>A', 'A>B'])
  })

  test('a node keeps its strongest outgoing edge even when below the share', () => {
    // X>Y is 1, far below 10% of 40, but it is the only outgoing edge of X; Y's strongest incoming is Z>Y
    const g = graph([edge('Z', 'Y', 40), edge('X', 'Y', 1)])
    expect(pairs(GraphView.prune(g, 0.1))).toEqual(['Z>Y', 'X>Y'])
  })

  test('a node keeps its strongest incoming edge even when below the share', () => {
    // A>B is 2, below 10% of 40, but it is the only incoming edge of B; A's strongest outgoing is A>C
    const g = graph([edge('A', 'C', 40), edge('A', 'B', 2), edge('C', 'D', 30)])
    expect(pairs(GraphView.prune(g, 0.1))).toEqual(['A>C', 'A>B', 'C>D'])
  })

  test('strongest is by count, not by order', () => {
    // A>C (2) comes first but A>B (5) is A's strongest outgoing; C's strongest incoming is D>C (30)
    const g = graph([edge('A', 'C', 2), edge('A', 'B', 5), edge('D', 'E', 40), edge('D', 'C', 30)])
    expect(pairs(GraphView.prune(g, 0.5))).toEqual(['A>B', 'D>E', 'D>C'])
  })

  test('the self-loop is not a node strongest edge', () => {
    // A>A (573) is not counted for connectivity, so A>B (1) is kept as A's strongest non-self outgoing
    const g = graph([edge('A', 'A', 573), edge('A', 'B', 1), edge('C', 'B', 40)])
    expect(pairs(GraphView.prune(g, 0.1))).toEqual(['A>A', 'A>B', 'C>B'])
  })

  test('nodes are kept even when all their edges are dropped', () => {
    const g = graph([edge('A', 'B', 40), edge('C', 'D', 1)])
    const pruned = GraphView.prune(g, 1)
    expect(pruned.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D'])
  })
})
