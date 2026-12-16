import { describe, expect, test } from 'bun:test'

import { ChainFolder } from './chain-folder'
import { FlowEdges } from './flow-edges'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

function node(id: string, count: number, over: Partial<GraphNode> = {}): GraphNode {
  return {
    id,
    label: id,
    group: id,
    count,
    traces: count,
    meanMs: 10,
    position: 0.5,
    tokens: 1,
    tokensOut: 2,
    flagged: [],
    failed: 0,
    loops: 0,
    idleWaits: 0,
    intents: [],
    intentEvents: [],
    ...over,
  }
}

function edge(from: string, to: string, count: number, meanMs = 0): GraphEdge {
  return { from, to, count, meanMs }
}

function graphOf(nodes: GraphNode[], edges: GraphEdge[]): Graph {
  return { nodes, edges, traceCount: 1 }
}

const NONE = new Set<string>()

/** a -> b -> c -> d -> e, every node and link count 10 */
function fiveChain(): Graph {
  const ids = ['a', 'b', 'c', 'd', 'e']
  const nodes = ids.map((id) => node(id, 10))
  const edges = ids.slice(0, -1).map((id, i) => edge(id, ids[i + 1], 10))
  return graphOf(nodes, edges)
}

describe('ChainFolder.fold', () => {
  test('folds a 5-node chain into one group with summed fields and the expected id', () => {
    const r = ChainFolder.fold(fiveChain(), NONE, NONE)
    expect(r.graph.nodes.length).toBe(1)
    const f = r.graph.nodes[0]
    expect(f.id).toBe('fold:a')
    expect(f.count).toBe(50)
    expect(f.traces).toBe(10)
    expect(f.meanMs).toBe(50)
    expect(f.tokens).toBe(5)
    expect(f.tokensOut).toBe(10)
    expect(f.position).toBeCloseTo(0.5)
    expect(r.graph.edges).toEqual([])
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  test('the folded label and group come from the member with the highest count', () => {
    const nodes = [node('a', 10), node('b', 30, { label: 'Big', group: 'grp' }), node('c', 10)]
    const edges = [edge('a', 'b', 20), edge('b', 'c', 20)]
    const f = ChainFolder.fold(graphOf(nodes, edges), NONE, NONE).graph.nodes[0]
    expect(f.label).toBe('Big')
    expect(f.group).toBe('grp')
  })

  test('a branch point ends the chain and stays outside the members after it', () => {
    const nodes = ['a', 'b', 'c', 'd', 'e', 'x'].map((id) => node(id, 10))
    const edges = [edge('a', 'b', 10), edge('b', 'c', 10), edge('c', 'd', 10), edge('d', 'e', 10), edge('c', 'x', 10)]
    const r = ChainFolder.fold(graphOf(nodes, edges), NONE, NONE)
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c'])
    expect(r.graph.nodes.map((n) => n.id).sort()).toEqual(['d', 'e', 'fold:a', 'x'])
  })

  test('a chain of 2 stays', () => {
    const r = ChainFolder.fold(graphOf([node('a', 10), node('b', 10)], [edge('a', 'b', 10)]), NONE, NONE)
    expect(r.groups.size).toBe(0)
    expect(r.graph.nodes.map((n) => n.id)).toEqual(['a', 'b'])
  })

  test('protect splits a chain and the protected node stays visible', () => {
    const r = ChainFolder.fold(fiveChain(), NONE, new Set(['c']))
    expect(r.groups.size).toBe(0)
    expect(r.graph.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  test('a protected node in the middle leaves the rest of a longer chain folded', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    const nodes = ids.map((id) => node(id, 10))
    const edges = ids.slice(0, -1).map((id, i) => edge(id, ids[i + 1], 10))
    const r = ChainFolder.fold(graphOf(nodes, edges), NONE, new Set(['b']))
    expect(r.groups.get('fold:c')).toEqual(['c', 'd', 'e', 'f', 'g'])
    expect(r.graph.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'fold:c'])
  })

  test('an unfolded chain is returned unfolded: its members stay visible', () => {
    const r = ChainFolder.fold(fiveChain(), new Set(['fold:a']), NONE)
    expect(r.graph.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(r.graph.edges.length).toBe(4)
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(r.ofNode.get('c')).toBe('fold:a')
  })

  test('unknown ids in unfolded are ignored', () => {
    const r = ChainFolder.fold(fiveChain(), new Set(['fold:zzz']), NONE)
    expect(r.graph.nodes.map((n) => n.id)).toEqual(['fold:a'])
  })

  test('edges into the first member and out of the last are re-pointed to the fold id', () => {
    // y has a second incoming link (from z), so it is not a chain member; x -> a is too weak to join
    const nodes = ['x', 'a', 'b', 'c', 'y', 'z'].map((id) => node(id, 10))
    const edges = [edge('x', 'a', 4, 100), edge('a', 'b', 10), edge('b', 'c', 10), edge('c', 'y', 6, 50), edge('z', 'y', 1, 0)]
    const r = ChainFolder.fold(graphOf(nodes, edges), NONE, NONE)
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c'])
    expect(r.graph.edges).toEqual([edge('x', 'fold:a', 4, 100), edge('fold:a', 'y', 6, 50), edge('z', 'y', 1, 0)])
  })

  test('a link between two folded chains keeps its count and duration', () => {
    // c branches to p and z, so the chain a-b-c ends at c and p-q-r is a chain of its own
    const ids = ['a', 'b', 'c', 'p', 'q', 'r', 'z']
    const nodes = ids.map((id) => node(id, 10))
    const edges = [edge('a', 'b', 10), edge('b', 'c', 10), edge('c', 'p', 7, 300), edge('c', 'z', 3, 100), edge('p', 'q', 10), edge('q', 'r', 10)]
    const r = ChainFolder.fold(graphOf(nodes, edges), NONE, NONE)
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c'])
    expect(r.groups.get('fold:p')).toEqual(['p', 'q', 'r'])
    expect(r.graph.edges).toContainEqual(edge('fold:a', 'fold:p', 7, 300))
    expect(r.graph.edges).toContainEqual(edge('fold:a', 'z', 3, 100))
  })

  test('groups and ofNode are consistent', () => {
    const r = ChainFolder.fold(fiveChain(), NONE, NONE)
    for (const [id, members] of r.groups) {
      for (const m of members) expect(r.ofNode.get(m)).toBe(id)
    }
    expect(r.ofNode.size).toBe(5)
  })

  test('the whole graph as one chain folds to one selectable node', () => {
    const r = ChainFolder.fold(fiveChain(), NONE, NONE)
    expect(r.graph.nodes.length).toBe(1)
    expect(r.graph.edges.length).toBe(0)
  })

  test('a graph of one node folds nothing', () => {
    const r = ChainFolder.fold(graphOf([node('a', 3)], []), NONE, NONE)
    expect(r.graph.nodes.map((n) => n.id)).toEqual(['a'])
    expect(r.groups.size).toBe(0)
  })

  test('a link with a count under half the larger end breaks the chain', () => {
    const nodes = [node('a', 10), node('b', 10), node('c', 10), node('d', 10)]
    const edges = [edge('a', 'b', 10), edge('b', 'c', 4), edge('c', 'd', 10)]
    const r = ChainFolder.fold(graphOf(nodes, edges), NONE, NONE)
    expect(r.groups.size).toBe(0)
  })

  test('self loops do not count as chain links', () => {
    const nodes = [node('a', 10), node('b', 10), node('c', 10)]
    const edges = [edge('a', 'b', 10), edge('b', 'b', 5), edge('b', 'c', 10)]
    const r = ChainFolder.fold(graphOf(nodes, edges), NONE, NONE)
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c'])
  })

  test('a chain passes through a node with a weaker extra in-edge when the chain links are the strongest ones', () => {
    const nodes = ['a', 'b', 'c', 'd', 'x'].map((id) => node(id, 10))
    const edges = [edge('a', 'b', 10), edge('b', 'c', 10), edge('c', 'd', 10), edge('x', 'c', 3)]
    const g = graphOf(nodes, edges)
    expect(ChainFolder.fold(g, NONE, NONE).groups.size).toBe(0)
    const r = ChainFolder.fold(g, NONE, NONE, FlowEdges.chainLinks(g))
    expect(r.groups.get('fold:a')).toEqual(['a', 'b', 'c', 'd'])
  })
})
