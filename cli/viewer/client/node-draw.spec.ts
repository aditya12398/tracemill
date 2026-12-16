import { describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'
import { SpineLayout } from './spine-layout'
import type { Graph, GraphNode } from '../../../hooks/process/analysis/flow-graph'

function node(id: string, over: Partial<GraphNode> = {}): GraphNode {
  return {
    id,
    label: id,
    group: id,
    count: 5,
    traces: 5,
    meanMs: 0,
    position: 0,
    tokens: 0,
    tokensOut: 0,
    failed: 0,
    loops: 0,
    idleWaits: 0,
    flagged: [],
    intents: [],
    intentEvents: [],
    ...over,
  }
}

describe('self-loop tick', () => {
  const graph: Graph = {
    nodes: [node('A', { position: 0 }), node('B', { position: 0.5 })],
    edges: [{ from: 'A', to: 'B', count: 5, meanMs: 0 }, { from: 'B', to: 'B', count: 573, meanMs: 0 }],
    traceCount: 1,
  }

  test('a self-loop is a straight tick, with no curve', () => {
    const { edges } = SpineLayout.place(graph, { maxSpine: 12 })
    const self = edges.find((e) => e.from === 'B' && e.to === 'B')!
    expect(self.path).toMatch(/^M [\d.]+ [\d.]+ L [\d.]+ [\d.]+$/)
    expect(self.arc).toBe(false)
  })

  test('the tick starts at the right edge of its node', () => {
    const layout = SpineLayout.place(graph, { maxSpine: 12 })
    const b = layout.nodes.find((n) => n.id === 'B')!
    const self = layout.edges.find((e) => e.from === 'B' && e.to === 'B')!
    expect(self.p0.x).toBe(b.x + b.w)
    expect(self.mid.x).toBeGreaterThan(b.x + b.w)
  })
})

describe('node colour', () => {
  test('a plain node uses the default fill and stroke', () => {
    expect(GraphView.nodeStyle(node('A'), false)).toEqual({ fill: '#efe7d5', stroke: '#cdbfa3' })
  })

  test('a node with a failed share of 10% or more is red', () => {
    expect(GraphView.nodeStyle(node('A', { failed: 1, count: 10 }), false)).toEqual({ fill: '#f3dad0', stroke: '#c8432b' })
  })

  test('a node flagged rework or deviation is red (high cost: see red-nodes.spec.ts)', () => {
    for (const kind of ['rework', 'deviation'] as const) {
      expect(GraphView.nodeStyle(node('A', { flagged: [kind] }), false)).toEqual({ fill: '#f3dad0', stroke: '#c8432b' })
    }
  })

  test('a node flagged only as a loop or an idle wait is not red', () => {
    for (const kind of ['loop', 'idle_wait', 'user_wait', 'context_break'] as const) {
      expect(GraphView.nodeStyle(node('A', { flagged: [kind] }), false)).toEqual({ fill: '#efe7d5', stroke: '#cdbfa3' })
    }
  })

  test('the selected node is filled with the accent, whatever its flags', () => {
    expect(GraphView.nodeStyle(node('A', { flagged: ['high_cost'] }), true)).toEqual({ fill: '#2f4b6e', stroke: 'none' })
  })
})
