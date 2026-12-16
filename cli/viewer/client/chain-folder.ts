import type { Graph, GraphEdge, GraphNode, IntentEvent } from '../../../hooks/process/analysis/flow-graph'

export interface FoldResult {
  graph: Graph
  /** fold id -> member node ids, in chain order; unfolded chains are listed too */
  groups: Map<string, string[]>
  /** member node id -> fold id, for every member of every chain */
  ofNode: Map<string, string>
}

const MIN_CHAIN = 3
const PREFIX = 'fold:'

/**
 * Chains of single-path steps: 3 or more nodes n1 -> n2 -> ... where n1 has one outgoing link, the last node
 * has one incoming link, every node in between has one of each, and each link carries at least half the
 * count of its larger end. A branch point or merge therefore ends a chain. Protected nodes never join one.
 */
export class ChainFolder {
  /** `reads` are the links the chain rule counts (default: every edge of the graph); the edges are re-pointed from all of `graph.edges` */
  static fold(graph: Graph, unfolded: ReadonlySet<string>, protect: ReadonlySet<string>, reads: readonly GraphEdge[] = graph.edges): FoldResult {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const out = new Map<string, GraphEdge[]>()
    const inc = new Map<string, GraphEdge[]>()
    for (const e of reads) {
      if (e.from === e.to) continue
      out.set(e.from, [...(out.get(e.from) ?? []), e])
      inc.set(e.to, [...(inc.get(e.to) ?? []), e])
    }
    const eligible = (id: string): boolean => byId.has(id) && !protect.has(id)
    const succ = (id: string): string | undefined => {
      const outs = out.get(id) ?? []
      if (outs.length !== 1 || !eligible(id)) return undefined
      const e = outs[0]
      if (!eligible(e.to) || (inc.get(e.to) ?? []).length !== 1) return undefined
      if (2 * e.count < Math.max(byId.get(id)!.count, byId.get(e.to)!.count)) return undefined
      return e.to
    }
    const hasPred = (id: string): boolean => {
      const ins = inc.get(id) ?? []
      return ins.length === 1 && succ(ins[0].from) === id
    }
    const seen = new Set<string>()
    const chains: string[][] = []
    for (const n of graph.nodes) {
      if (!eligible(n.id) || hasPred(n.id) || seen.has(n.id)) continue
      const path = [n.id]
      seen.add(n.id)
      for (let next = succ(path[path.length - 1]); next !== undefined && !seen.has(next); next = succ(path[path.length - 1])) {
        path.push(next)
        seen.add(next)
      }
      if (path.length >= MIN_CHAIN) chains.push(path)
    }

    const groups = new Map<string, string[]>()
    const ofNode = new Map<string, string>()
    const folding = new Map<string, string>()
    for (const members of chains) {
      const id = `${PREFIX}${members[0]}`
      groups.set(id, members)
      for (const m of members) ofNode.set(m, id)
      if (unfolded.has(id)) continue
      for (const m of members) folding.set(m, id)
    }

    const nodes: GraphNode[] = []
    const emitted = new Set<string>()
    for (const n of graph.nodes) {
      const id = folding.get(n.id)
      if (id === undefined) {
        nodes.push(n)
      } else if (!emitted.has(id)) {
        emitted.add(id)
        nodes.push(ChainFolder.merge(id, groups.get(id)!.map((m) => byId.get(m)!)))
      }
    }

    const map = (id: string): string => folding.get(id) ?? id
    const sums = new Map<string, GraphEdge>()
    for (const e of graph.edges) {
      const from = map(e.from)
      const to = map(e.to)
      if (from === to && e.from !== e.to && folding.get(e.from) === folding.get(e.to)) continue
      const key = JSON.stringify([from, to])
      const have = sums.get(key)
      if (have === undefined) {
        sums.set(key, { from, to, count: e.count, meanMs: e.meanMs })
      } else {
        const count = have.count + e.count
        sums.set(key, { from, to, count, meanMs: (have.meanMs * have.count + e.meanMs * e.count) / count })
      }
    }
    return { graph: { nodes, edges: [...sums.values()], traceCount: graph.traceCount }, groups, ofNode }
  }

  /** One node for a chain: the label and group of its busiest member, every total summed. */
  private static merge(id: string, members: GraphNode[]): GraphNode {
    const top = members.reduce((a, b) => (b.count > a.count ? b : a))
    const sum = (pick: (n: GraphNode) => number): number => members.reduce((s, n) => s + pick(n), 0)
    const intentEvents = new Map<string, IntentEvent>()
    for (const m of members) for (const ie of m.intentEvents) if (!intentEvents.has(ie.id)) intentEvents.set(ie.id, ie)
    return {
      id,
      label: top.label,
      group: top.group,
      count: sum((n) => n.count),
      traces: Math.max(...members.map((n) => n.traces)),
      meanMs: sum((n) => n.meanMs),
      position: sum((n) => n.position) / members.length,
      tokens: sum((n) => n.tokens),
      tokensOut: sum((n) => n.tokensOut),
      failed: sum((n) => n.failed),
      loops: sum((n) => n.loops),
      idleWaits: sum((n) => n.idleWaits),
      flagged: [...new Set(members.flatMap((n) => n.flagged))],
      intents: members.flatMap((n) => n.intents),
      intentEvents: [...intentEvents.values()],
    }
  }
}
