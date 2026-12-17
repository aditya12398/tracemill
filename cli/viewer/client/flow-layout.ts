import { FlowEdges } from './flow-edges'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'
import type { Marker, Placed } from './spine-layout'

export interface FlowEdge {
  from: string
  to: string
  /** next: the row below; skip: further down, on the left; back: up the page, on the right */
  kind: 'next' | 'skip' | 'back'
  path: string
  label: Marker
  highlighted: boolean
}
export interface FlowDrawing { nodes: Placed[]; edges: FlowEdge[]; width: number; height: number; start: Marker; end: Marker }

interface Routed { edge: GraphEdge; from: number; to: number; lane: number }

const BOX_W = 300
const BOX_H = 56
const PITCH = 92
const TOP = 70
const MARKER = 40
const BOTTOM = 70
const LANE = 30
const MARGIN = 48
/** where a lane leaves and enters a box, measured from its top */
const OUT_Y = 18
const IN_Y = 38

/** One step per row in the order the work happens, so direction reads from the page and no line crosses a box. */
export class FlowLayout {
  static place(graph: Graph, selected: string | null): FlowDrawing {
    if (graph.nodes.length === 0) return { nodes: [], edges: [], width: 0, height: 0, start: { x: 0, y: 0 }, end: { x: 0, y: 0 } }
    const order = FlowLayout.order(graph)
    const row = new Map(order.map((n, i) => [n.id, i]))
    const picked = FlowEdges.pick(graph, selected)
    const routed = FlowLayout.joined(graph, order, picked.edges).map((edge): Routed => ({ edge, from: row.get(edge.from)!, to: row.get(edge.to)!, lane: 0 }))
    const skips = FlowLayout.lanes(routed.filter((r) => r.to > r.from + 1))
    const backs = FlowLayout.lanes(routed.filter((r) => r.to < r.from))
    const left = MARGIN + skips * LANE
    const x = left
    const cx = x + BOX_W / 2
    const nodes: Placed[] = order.map((n, i) => ({ id: n.id, x, y: TOP + i * PITCH, w: BOX_W, h: BOX_H }))
    const edges = routed.map((r): FlowEdge => FlowLayout.route(r, nodes, picked.highlighted.has(FlowEdges.key(r.edge))))
    const last = nodes[nodes.length - 1]
    return {
      nodes,
      edges,
      width: x + BOX_W + backs * LANE + MARGIN,
      height: last.y + BOX_H + BOTTOM,
      start: { x: cx, y: TOP - MARKER },
      end: { x: cx, y: last.y + BOX_H + MARKER },
    }
  }

  /** A step drawn with no way in reads as unconnected, so it keeps its strongest one, however rare. */
  private static joined(graph: Graph, order: GraphNode[], edges: GraphEdge[]): GraphEdge[] {
    const reached = new Set(edges.filter((e) => e.from !== e.to).map((e) => e.to))
    const added = order.slice(1).filter((n) => !reached.has(n.id)).flatMap((n) => {
      const best = graph.edges.filter((e) => e.to === n.id && e.from !== n.id).sort((a, b) => b.count - a.count || (a.from < b.from ? -1 : 1))[0]
      return best ? [best] : []
    })
    return [...edges, ...added]
  }

  /** By average position in a task, then neighbours are swapped while that sends less work back up the page. */
  private static order(graph: Graph): GraphNode[] {
    const order = [...graph.nodes].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))
    const weight = new Map(graph.edges.map((e) => [FlowEdges.key(e), e.count]))
    const count = (from: GraphNode, to: GraphNode): number => weight.get(FlowEdges.key({ from: from.id, to: to.id })) ?? 0
    for (let pass = 0; pass < order.length; pass++) {
      let moved = false
      for (let i = 0; i + 1 < order.length; i++) {
        const [a, b] = [order[i], order[i + 1]]
        if (count(b, a) > count(a, b)) {
          order[i] = b
          order[i + 1] = a
          moved = true
        }
      }
      if (!moved) break
    }
    return order
  }

  /** Gives each line the innermost lane whose rows are free, short lines first; returns how many lanes that took. */
  private static lanes(routed: Routed[]): number {
    const taken: [number, number][][] = []
    const span = (r: Routed): [number, number] => [Math.min(r.from, r.to), Math.max(r.from, r.to)]
    for (const r of [...routed].sort((a, b) => Math.abs(a.to - a.from) - Math.abs(b.to - b.from) || a.from - b.from)) {
      const [lo, hi] = span(r)
      let lane = taken.findIndex((used) => used.every(([a, b]) => hi <= a || lo >= b))
      if (lane < 0) lane = taken.push([]) - 1
      taken[lane].push([lo, hi])
      r.lane = lane + 1
    }
    return taken.length
  }

  private static route(r: Routed, nodes: Placed[], highlighted: boolean): FlowEdge {
    const a = nodes[r.from]
    const b = nodes[r.to]
    const base = { from: r.edge.from, to: r.edge.to, highlighted }
    if (r.to === r.from + 1) {
      const cx = a.x + a.w / 2
      return { ...base, kind: 'next', path: `M ${cx} ${a.y + a.h} L ${cx} ${b.y}`, label: { x: cx + 12, y: (a.y + a.h + b.y) / 2 + 4 } }
    }
    const back = r.to < r.from
    const side = back ? a.x + a.w : a.x
    const lane = back ? side + r.lane * LANE : side - r.lane * LANE
    const y0 = a.y + OUT_Y
    const y1 = b.y + IN_Y
    return {
      ...base,
      kind: back ? 'back' : 'skip',
      path: `M ${side} ${y0} L ${lane} ${y0} L ${lane} ${y1} L ${side} ${y1}`,
      label: { x: lane + (back ? 5 : -5), y: (y0 + y1) / 2 + 4 },
    }
  }
}
