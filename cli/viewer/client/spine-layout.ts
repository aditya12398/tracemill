import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'
import { GridLayout } from './grid-layout'

export interface Placed { id: string; x: number; y: number; w: number; h: number }
export type EdgeKind = 'spine' | 'branch' | 'loop' | 'skip' | 'self' | 'flow' | 'selected' | 'base'
export interface PlacedEdge { from: string; to: string; path: string; mid: { x: number; y: number }; arc: boolean; kind: EdgeKind; p0: Marker; p1: Marker; label?: boolean }
export interface Marker { x: number; y: number }
/** A folded spine's wrap: the stub under column `to - 1`'s last node, continuing in column `to` (0-based). */
export interface Wrap { x: number; y: number; to: number }
export interface Layout { nodes: Placed[]; edges: PlacedEdge[]; width: number; height: number; start: Marker | null; end: Marker | null; columns: number; wraps: Wrap[] }

interface Slot { x: number; row: number }

const BOX_W = 150
const BOX_H = 44
const PITCH = 76
const TOP = 60
const SPINE_X = 450
const BRANCH_X = 720
const BRANCH_STEP = 170
const LOOP_X = 190
const MAX_SPAN = 2
const BULGE = 110
const MARKER_GAP = 22
const BOTTOM_ROOM = 40
const SELF_TICK = 14
const SELF_GAP = 4

/**
 * One vertical spine (the main path, ordered by mean position), side branches to the right of their
 * predecessor's row, and at most one left-side loop per node for its strongest back edge.
 * Edges spanning more than two rows are left out of the layout (they stay in the Flags tab).
 */
export class SpineLayout {
  static place(graph: Graph, opts: { maxSpine: number; rows?: number; gap?: number; folded?: boolean; selected?: string | null }): Layout {
    if (opts.folded) return GridLayout.place(graph, { rows: opts.rows ?? 4, gap: opts.gap, selected: opts.selected })
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const spine = SpineLayout.spine(graph, byId, opts.maxSpine)
    const slots = SpineLayout.slots(graph, spine, SPINE_X, BRANCH_X)
    const nodes = graph.nodes.map((n) => {
      const s = slots.get(n.id)!
      return { id: n.id, x: s.x - BOX_W / 2, y: TOP + s.row * PITCH, w: BOX_W, h: BOX_H }
    })
    const pos = new Map(nodes.map((n) => [n.id, n]))
    const edges = SpineLayout.edges(graph, pos, slots)
    const bottom = nodes.reduce((b, n) => Math.max(b, n.y + n.h), 0)
    const right = nodes.reduce((r, n) => Math.max(r, n.x + n.w), LOOP_X)
    const top = spine.length === 0 ? null : slots.get(spine[0])!.row
    const last = spine.length === 0 ? null : slots.get(spine[spine.length - 1])!.row
    const start = top === null ? null : { x: SPINE_X, y: TOP + top * PITCH - MARKER_GAP }
    const end = last === null ? null : { x: SPINE_X, y: TOP + last * PITCH + BOX_H + MARKER_GAP }
    return {
      nodes,
      edges,
      width: right + 20,
      height: nodes.length === 0 ? 0 : bottom + BOTTOM_ROOM,
      start,
      end,
      columns: nodes.length === 0 ? 0 : 1,
      wraps: [],
    }
  }

  /** The main path from the earliest node along strongest outgoing edges, ordered by mean position. */
  private static spine(graph: Graph, byId: Map<string, GraphNode>, maxSpine: number): string[] {
    if (graph.nodes.length === 0) return []
    const first = [...graph.nodes].sort(SpineLayout.byPosition)[0]
    const path = [first.id]
    const seen = new Set(path)
    let cur = first.id
    while (path.length < maxSpine) {
      const next = graph.edges
        .filter((e) => e.from === cur && e.to !== cur && !seen.has(e.to) && byId.has(e.to))
        .sort((a, b) => b.count - a.count || SpineLayout.text(a.to, b.to))[0]
      if (next === undefined) break
      cur = next.to
      seen.add(cur)
      path.push(cur)
    }
    return path.sort((a, b) => SpineLayout.byPosition(byId.get(a)!, byId.get(b)!))
  }

  /** Spine nodes get row = spine index; every other node sits on its best placed predecessor's row. */
  private static slots(graph: Graph, spine: string[], spineX: number, branchX: number): Map<string, Slot> {
    const out = new Map<string, Slot>()
    spine.forEach((id, row) => out.set(id, { x: spineX, row }))
    let nextRow = spine.length
    const taken = new Map<number, number>()
    let pending = graph.nodes.filter((n) => !out.has(n.id)).sort(SpineLayout.byPosition)
    while (pending.length > 0) {
      const rest: GraphNode[] = []
      for (const n of pending) {
        const pred = SpineLayout.predecessor(graph, n.id, out)
        if (pred === undefined) {
          rest.push(n)
          continue
        }
        const row = out.get(pred)!.row
        const k = taken.get(row) ?? 0
        taken.set(row, k + 1)
        out.set(n.id, { x: branchX + k * BRANCH_STEP, row })
      }
      if (rest.length === pending.length) {
        const n = rest.shift()!
        out.set(n.id, { x: spineX, row: nextRow++ })
      }
      pending = rest
    }
    return out
  }

  private static predecessor(graph: Graph, id: string, placed: Map<string, Slot>): string | undefined {
    const incoming = graph.edges.filter((e) => e.to === id && e.from !== id && placed.has(e.from))
    return incoming.reduce<GraphEdge | undefined>((best, e) => (best === undefined || e.count > best.count ? e : best), undefined)?.from
  }

  private static edges(graph: Graph, pos: Map<string, Placed>, slots: Map<string, Slot>): PlacedEdge[] {
    const loops = SpineLayout.strongestBack(graph, slots)
    const out: PlacedEdge[] = []
    for (const e of graph.edges) {
      const a = pos.get(e.from)!
      const b = pos.get(e.to)!
      if (e.from === e.to) {
        out.push(SpineLayout.self(a))
        continue
      }
      const sa = slots.get(e.from)!
      const sb = slots.get(e.to)!
      const span = sb.row - sa.row
      if (Math.abs(span) > MAX_SPAN) continue
      if (span < 0) {
        if (loops.get(e.from) === e && sa.x === SPINE_X && sb.x === SPINE_X) out.push(SpineLayout.loop(a, b))
        continue
      }
      const kind: EdgeKind = sa.x === SPINE_X && sb.x === SPINE_X ? (span === 1 ? 'spine' : 'skip') : 'branch'
      out.push({ ...SpineLayout.forward(e, a, b, span), kind })
    }
    return out
  }

  /** The strongest back edge (target above source) per source node. */
  private static strongestBack(graph: Graph, slots: Map<string, Slot>): Map<string, GraphEdge> {
    const best = new Map<string, GraphEdge>()
    for (const e of graph.edges) {
      if (e.from === e.to || slots.get(e.to)!.row >= slots.get(e.from)!.row) continue
      const have = best.get(e.from)
      if (have === undefined || e.count > have.count) best.set(e.from, e)
    }
    return best
  }

  /** A short straight tick out of the node's right edge; its label sits just past the tick. */
  private static self(a: Placed): PlacedEdge {
    const x = a.x + a.w
    const y = a.y + a.h / 2
    const end = x + SELF_TICK
    return {
      from: a.id,
      to: a.id,
      path: `M ${x} ${y} L ${end} ${y}`,
      mid: { x: end + SELF_GAP, y },
      arc: false,
      kind: 'self',
      p0: { x, y },
      p1: { x: end, y },
    }
  }

  private static loop(a: Placed, b: Placed): PlacedEdge {
    const sy = a.y + a.h / 2
    const ty = b.y + a.h / 2
    return {
      from: a.id,
      to: b.id,
      path: `M ${a.x} ${sy} L ${LOOP_X} ${sy} L ${LOOP_X} ${ty} L ${b.x} ${ty}`,
      mid: { x: LOOP_X, y: (sy + ty) / 2 },
      arc: true,
      kind: 'loop',
      p0: { x: a.x, y: sy },
      p1: { x: b.x, y: ty },
    }
  }

  private static forward(e: GraphEdge, a: Placed, b: Placed, span: number): Omit<PlacedEdge, 'kind'> {
    const base = { from: e.from, to: e.to }
    if (span === 0) {
      const toRight = b.x > a.x
      const sx = toRight ? a.x + a.w : a.x
      const ex = toRight ? b.x : b.x + b.w
      const y = a.y + a.h / 2
      return { ...base, path: `M ${sx} ${y} L ${ex} ${y}`, mid: { x: (sx + ex) / 2, y }, arc: false, p0: { x: sx, y }, p1: { x: ex, y } }
    }
    if (a.x === b.x) {
      const cx = a.x + a.w / 2
      const sy = a.y + a.h
      const ey = b.y
      const p0 = { x: cx, y: sy }
      const p1 = { x: cx, y: ey }
      if (span === 1) return { ...base, path: `M ${cx} ${sy} L ${cx} ${ey}`, mid: { x: cx, y: (sy + ey) / 2 }, arc: false, p0, p1 }
      return {
        ...base,
        path: `M ${cx} ${sy} C ${cx + BULGE} ${sy + 30}, ${cx + BULGE} ${ey - 30}, ${cx} ${ey}`,
        mid: { x: cx + BULGE * 0.75, y: (sy + ey) / 2 },
        arc: true,
        p0,
        p1,
      }
    }
    const toRight = b.x > a.x
    const sx = toRight ? a.x + a.w : a.x
    const ex = toRight ? b.x : b.x + b.w
    const sy = a.y + a.h / 2
    const ey = b.y + a.h / 2
    const mx = (sx + ex) / 2
    return { ...base, path: `M ${sx} ${sy} C ${mx} ${sy}, ${mx} ${ey}, ${ex} ${ey}`, mid: { x: mx, y: (sy + ey) / 2 }, arc: true, p0: { x: sx, y: sy }, p1: { x: ex, y: ey } }
  }

  private static byPosition(a: GraphNode, b: GraphNode): number {
    return a.position - b.position || SpineLayout.text(a.id, b.id)
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
