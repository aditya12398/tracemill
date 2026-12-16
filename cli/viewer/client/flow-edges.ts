import type { Graph, GraphEdge } from '../../../hooks/process/analysis/flow-graph'

export interface Picked {
  /** the edges to draw: flow edges, the strong extras (capped), and the selected node's highlighted edges */
  edges: GraphEdge[]
  /** keys of the flow edges (each node's strongest outgoing edge) */
  flow: Set<string>
  /** keys of the selected node's six strongest incoming and six strongest outgoing edges */
  highlighted: Set<string>
}

const EXTRA_SHARE = 0.25
const CAP_PER_NODE = 1.5
const HIGHLIGHT = 6

/** Which edges a folded graph draws: each node's strongest way on, the strong extras, and the selected node's edges. */
export class FlowEdges {
  static key(e: { from: string; to: string }): string {
    return `${e.from}\n${e.to}`
  }

  /** each node's strongest outgoing non-self edge; a tie goes to the higher count, then the lower target id */
  static flow(graph: Graph): GraphEdge[] {
    const best = new Map<string, GraphEdge>()
    for (const e of graph.edges) {
      if (e.from === e.to) continue
      const have = best.get(e.from)
      if (have === undefined || FlowEdges.stronger(e, have, (x) => x.to)) best.set(e.from, e)
    }
    return [...best.values()]
  }

  /** the edges the chain rule reads: strongest out of their source and strongest in of their target */
  static chainLinks(graph: Graph): GraphEdge[] {
    const out = FlowEdges.strongestBy(graph.edges, (e) => e.from, (e) => e.to)
    const inc = FlowEdges.strongestBy(graph.edges, (e) => e.to, (e) => e.from)
    return graph.edges.filter((e) => e.from !== e.to && out.get(e.from) === e && inc.get(e.to) === e)
  }

  static pick(graph: Graph, selected: string | null): Picked {
    const others = graph.edges.filter((e) => e.from !== e.to)
    const flow = FlowEdges.flow(graph)
    const flowKeys = new Set(flow.map((e) => FlowEdges.key(e)))
    const max = Math.max(0, ...others.map((e) => e.count))
    const extras = others
      .filter((e) => !flowKeys.has(FlowEdges.key(e)) && e.count >= EXTRA_SHARE * max)
      .sort((a, b) => b.count - a.count || FlowEdges.text(FlowEdges.key(a), FlowEdges.key(b)))
    const cap = Math.floor(CAP_PER_NODE * graph.nodes.length)
    const drawn = new Map<string, GraphEdge>()
    for (const e of [...flow, ...extras.slice(0, Math.max(0, cap - flow.length))]) drawn.set(FlowEdges.key(e), e)
    const highlighted = new Set<string>()
    if (selected !== null) {
      const ins = others.filter((e) => e.to === selected).sort((a, b) => b.count - a.count || FlowEdges.text(a.from, b.from)).slice(0, HIGHLIGHT)
      const outs = others.filter((e) => e.from === selected).sort((a, b) => b.count - a.count || FlowEdges.text(a.to, b.to)).slice(0, HIGHLIGHT)
      for (const e of [...ins, ...outs]) {
        highlighted.add(FlowEdges.key(e))
        drawn.set(FlowEdges.key(e), e)
      }
    }
    return { edges: [...drawn.values()], flow: flowKeys, highlighted }
  }

  /** the edge whose `end` is strongest per key: higher count, then the lower id of the other end */
  private static strongestBy(edges: GraphEdge[], key: (e: GraphEdge) => string, end: (e: GraphEdge) => string): Map<string, GraphEdge> {
    const best = new Map<string, GraphEdge>()
    for (const e of edges) {
      if (e.from === e.to) continue
      const have = best.get(key(e))
      if (have === undefined || FlowEdges.stronger(e, have, end)) best.set(key(e), e)
    }
    return best
  }

  private static stronger(a: GraphEdge, b: GraphEdge, end: (e: GraphEdge) => string): boolean {
    return a.count > b.count || (a.count === b.count && FlowEdges.text(end(a), end(b)) < 0)
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
