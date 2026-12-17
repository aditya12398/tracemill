import { describe, expect, test } from 'bun:test'

import { FlowLayout, type FlowEdge } from './flow-layout'
import type { Graph, GraphNode } from '../../../hooks/process/analysis/flow-graph'

function node(id: string, position: number): GraphNode {
  return { id, label: id, group: id, count: 10, traces: 1, meanMs: 0, position, tokens: 0, tokensOut: 0, failed: 0, loops: 0, idleWaits: 0, flagged: [], intents: [], intentEvents: [] }
}
function graph(ids: string[], edges: [string, string, number][]): Graph {
  return { nodes: ids.map((id, i) => node(id, i / ids.length)), edges: edges.map(([from, to, count]) => ({ from, to, count, meanMs: 0 })), traceCount: 1 }
}
const of = (edges: FlowEdge[], from: string, to: string): FlowEdge => edges.find((e) => e.from === from && e.to === to)!
/** the x of every vertical stretch of a path made of M and L commands */
const verticals = (d: string): number[] => {
  const points = [...d.matchAll(/[ML] ([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
  return points.slice(1).flatMap((p, i) => (p[0] === points[i][0] && p[1] !== points[i][1] ? [p[0]] : []))
}

describe('FlowLayout', () => {
  const g = graph(['a', 'b', 'c', 'd'], [['a', 'b', 9], ['b', 'c', 9], ['c', 'd', 9], ['b', 'a', 4], ['a', 'c', 5], ['d', 'a', 3], ['c', 'c', 7]])
  const layout = FlowLayout.place(g, null)

  test('one step per row, in order, centred in one column, between Start and End', () => {
    expect(layout.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(new Set(layout.nodes.map((n) => n.x)).size).toBe(1)
    const ys = layout.nodes.map((n) => n.y)
    expect(ys).toEqual([...ys].sort((x, y) => x - y))
    expect(layout.start.y).toBeLessThan(ys[0])
    expect(layout.end.y).toBeGreaterThan(ys[3] + layout.nodes[3].h)
  })

  test('the next step runs straight down; a skip runs on the left; going back runs on the right', () => {
    const box = layout.nodes[0]
    expect(of(layout.edges, 'a', 'b').kind).toBe('next')
    expect(of(layout.edges, 'a', 'c').kind).toBe('skip')
    expect(Math.max(...verticals(of(layout.edges, 'a', 'c').path))).toBeLessThan(box.x)
    for (const [from, to] of [['b', 'a'], ['d', 'a']]) {
      expect(of(layout.edges, from, to).kind).toBe('back')
      expect(Math.min(...verticals(of(layout.edges, from, to).path))).toBeGreaterThan(box.x + box.w)
    }
  })

  test('both directions of a cycle are separate lines', () => {
    expect(of(layout.edges, 'a', 'b').path).not.toBe(of(layout.edges, 'b', 'a').path)
    expect(verticals(of(layout.edges, 'b', 'a').path)[0]).not.toBe(verticals(of(layout.edges, 'a', 'b').path)[0])
  })

  test('lanes whose rows overlap do not share a line', () => {
    expect(verticals(of(layout.edges, 'b', 'a').path)[0]).not.toBe(verticals(of(layout.edges, 'd', 'a').path)[0])
  })

  test('a step repeating itself is not drawn as a line', () => {
    expect(layout.edges.some((e) => e.from === e.to)).toBe(false)
  })

  test('steps are reordered when that leaves fewer lines going back', () => {
    // by average position c comes before b, but the work goes a → b → c
    const swapped: Graph = { ...graph(['a', 'c', 'b'], [['a', 'b', 20], ['b', 'c', 20], ['c', 'b', 2]]) }
    expect(FlowLayout.place(swapped, null).nodes.map((n) => n.id)).toEqual(['a', 'b', 'c'])
  })

  test('the selected step keeps all its connections and marks them', () => {
    const many = graph(['a', 'b', 'c', 'd'], [['a', 'b', 100], ['b', 'c', 100], ['c', 'd', 100], ['a', 'd', 1], ['a', 'c', 90]])
    expect(FlowLayout.place(many, null).edges.some((e) => e.from === 'a' && e.to === 'd')).toBe(false)
    expect(of(FlowLayout.place(many, 'd').edges, 'a', 'd').highlighted).toBe(true)
  })

  test('the whole drawing fits inside its width and height, and an empty graph has no size', () => {
    for (const e of layout.edges) for (const m of e.path.matchAll(/[ML] ([\d.]+) ([\d.]+)/g)) {
      expect(Number(m[1])).toBeGreaterThanOrEqual(0)
      expect(Number(m[1])).toBeLessThanOrEqual(layout.width)
      expect(Number(m[2])).toBeLessThanOrEqual(layout.height)
    }
    expect(FlowLayout.place({ nodes: [], edges: [], traceCount: 0 }, null).height).toBe(0)
  })
})
