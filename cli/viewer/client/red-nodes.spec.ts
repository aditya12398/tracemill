import { describe, expect, test } from 'bun:test'

import { GraphView } from './graph-view'
import type { GraphNode } from '../../../hooks/process/analysis/flow-graph'

const PLAIN = { fill: '#efe7d5', stroke: '#cdbfa3' }
const RED = { fill: '#f3dad0', stroke: '#c8432b' }

function node(over: Partial<GraphNode> = {}): GraphNode {
  return {
    id: 'A', label: 'A', group: 'A', count: 10, traces: 5, meanMs: 0, position: 0, tokens: 0, tokensOut: 0,
    failed: 0, loops: 0, idleWaits: 0, flagged: [], intents: [], intentEvents: [], ...over,
  }
}

describe('red nodes: high cost needs half the node', () => {
  test('a node touched by a single high_cost event is not red', () => {
    expect(GraphView.nodeStyle(node({ flagged: ['high_cost'] }), false, 1)).toEqual(PLAIN)
  })

  test('a node whose high_cost evidence is under half its events is not red', () => {
    expect(GraphView.nodeStyle(node({ flagged: ['high_cost'] }), false, 4)).toEqual(PLAIN)
  })

  test('a node whose high_cost evidence is at least half its events is red', () => {
    expect(GraphView.nodeStyle(node({ flagged: ['high_cost'] }), false, 5)).toEqual(RED)
    expect(GraphView.nodeStyle(node({ flagged: ['high_cost'] }), false, 10)).toEqual(RED)
  })

  test('a high_cost flag with no evidence on the node does not make it red', () => {
    expect(GraphView.nodeStyle(node({ flagged: ['high_cost'], count: 1 }), false, 0)).toEqual(PLAIN)
  })
})

describe('red nodes: rework, deviation and failures', () => {
  test('a node flagged rework or deviation is red, whatever its high cost share', () => {
    for (const kind of ['rework', 'deviation'] as const) {
      expect(GraphView.nodeStyle(node({ flagged: [kind] }), false, 0)).toEqual(RED)
    }
  })

  test('a failed share of 10% or more is still red', () => {
    expect(GraphView.nodeStyle(node({ failed: 1, count: 10 }), false, 0)).toEqual(RED)
    expect(GraphView.nodeStyle(node({ failed: 1, count: 11 }), false, 0)).toEqual(PLAIN)
  })

  test('a loop never colours a node', () => {
    expect(GraphView.nodeStyle(node({ loops: 9, flagged: ['loop'] }), false, 0)).toEqual(PLAIN)
  })
})
