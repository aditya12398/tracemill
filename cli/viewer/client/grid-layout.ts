import type { Layout, Marker, Placed, PlacedEdge, EdgeKind } from './spine-layout'
import { FlowEdges } from './flow-edges'
import type { Graph, GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

export interface GridOptions {
  rows: number
  selected?: string | null
  gap?: number
  /** the text a flow or selected edge's label shows */
  text?: (e: GraphEdge) => string
}
export interface Rect { x: number; y: number; w: number; h: number }
export interface LabelItem { key: string; x: number; y: number; text: string }

const BOX_W = 210
const BOX_H = 56
const PITCH = 110
const TOP = 90
const FIRST_X = 150
const GAP = 70
const MAX_GAP = 400
const MIN_ROWS = 4
const MAX_ROWS = 9
const SIDE = 60
const BOTTOM = 130
const STUB = 22
const OFFSET = 14
const LABEL_CHAR = 6.2
const LABEL_PAD = 8
const LABEL_H = 14
const LABEL_LIFT = 10

/**
 * Folded layout: nodes fill columns top to bottom in position order, `rows` per column, column centres
 * 150 + spacing k. Edges are the flow edges (see FlowEdges): straight when in one column, an S-curve
 * between columns. A label is kept only where it overlaps no earlier label.
 */
export class GridLayout {
  static place(graph: Graph, opts: GridOptions): Layout {
    const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, opts.rows))
    const gap = opts.gap ?? GAP
    const sorted = [...graph.nodes].sort(GridLayout.order)
    const centre = (c: number): number => FIRST_X + (BOX_W + gap) * c
    const nodes: Placed[] = sorted.map((n, i) => ({ id: n.id, x: centre(Math.floor(i / rows)) - BOX_W / 2, y: TOP + (i % rows) * PITCH, w: BOX_W, h: BOX_H }))
    if (nodes.length === 0) return { nodes, edges: [], width: 0, height: 0, start: null, end: null, columns: 0, wraps: [] }
    const pos = new Map(nodes.map((p) => [p.id, p]))
    const selected = opts.selected ?? null
    const picked = FlowEdges.pick(graph, selected)
    const text = opts.text ?? ((e: GraphEdge) => `${e.count}`)
    const routed = picked.edges.map((e) => {
      const kind: EdgeKind = picked.highlighted.has(FlowEdges.key(e)) ? 'selected' : picked.flow.has(FlowEdges.key(e)) ? 'flow' : 'base'
      return { graphEdge: e, edge: GridLayout.route(e, kind, pos.get(e.from)!, pos.get(e.to)!) }
    })
    const labelled = GridLayout.labelsFor(routed.filter((r) => r.edge.kind === 'flow' || r.edge.kind === 'selected').sort((a, b) => b.graphEdge.count - a.graphEdge.count || GridLayout.text(a.graphEdge.from, b.graphEdge.from)), text)
    const edges = routed.map((r) => ({ ...r.edge, label: labelled.has(FlowEdges.key(r.graphEdge)) }))
    const columns = Math.ceil(nodes.length / rows)
    const last = nodes[nodes.length - 1]
    return {
      nodes,
      edges,
      width: centre(columns - 1) + BOX_W / 2 + SIDE,
      height: Math.min(nodes.length, rows) * PITCH + BOTTOM,
      start: { x: FIRST_X, y: TOP - STUB },
      end: { x: centre(columns - 1), y: last.y + BOX_H + STUB },
      columns,
      wraps: [],
    }
  }

  /** the rows (4 to 9) that show `count` nodes largest in the pane at the default gap; a tie goes to fewer rows */
  static fit(count: number, pane: { w: number; h: number }): GridOptions {
    let best = MIN_ROWS
    for (let r = MIN_ROWS + 1; r <= MAX_ROWS; r++) {
      if (GridLayout.scaleOf(GridLayout.size(count, r, GAP), pane) > GridLayout.scaleOf(GridLayout.size(count, best, GAP), pane)) best = r
    }
    return { rows: best, gap: GridLayout.spread(count, best, pane) }
  }

  /** a pane wider than the drawing at the height-limited scale: widen the column gaps to fill it (70 to 400) */
  private static spread(count: number, rows: number, pane: { w: number; h: number }): number {
    const columns = Math.ceil(Math.max(1, count) / rows)
    if (columns < 2) return GAP
    const base = GridLayout.size(count, rows, GAP)
    const scale = Math.min(pane.w / base.width, pane.h / base.height)
    if (scale >= pane.w / base.width) return GAP
    const room = pane.w / scale - (FIRST_X + BOX_W / 2 + SIDE) - BOX_W * (columns - 1)
    return Math.min(MAX_GAP, Math.max(GAP, Math.floor(room / (columns - 1))))
  }

  /** how much the graph is shrunk to fit the pane: the smaller of the width and height ratios */
  static scale(layout: Layout, pane: { w: number; h: number }): number {
    return GridLayout.scaleOf({ width: layout.width, height: layout.height }, pane)
  }

  /** the keys of the labels kept from a list in priority order */
  static keepLabels(items: LabelItem[]): Set<string> {
    const kept = new Set<string>()
    const boxes: Rect[] = []
    for (const item of items) {
      const box = GridLayout.plate(item)
      if (boxes.some((b) => GridLayout.overlap(b, box))) continue
      boxes.push(box)
      kept.add(item.key)
    }
    return kept
  }

  /** the labels of the given edges, kept in order where they do not overlap */
  private static labelsFor(items: { graphEdge: GraphEdge; edge: PlacedEdge }[], text: (e: GraphEdge) => string): Set<string> {
    return GridLayout.keepLabels(items.map((i) => ({ key: FlowEdges.key(i.graphEdge), x: i.edge.mid.x, y: i.edge.mid.y, text: text(i.graphEdge) })))
  }

  private static plate(item: { x?: number; y?: number; text?: string }): Rect {
    const w = (item.text ?? '').length * LABEL_CHAR + LABEL_PAD
    return { x: (item.x ?? 0) - w / 2, y: (item.y ?? 0) - LABEL_H / 2, w, h: LABEL_H }
  }

  private static overlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  }

  /** same column: a vertical line between facing sides (14 px left when the rows are not adjacent); else an S-curve */
  private static route(e: GraphEdge, kind: EdgeKind, a: Placed, b: Placed): PlacedEdge {
    const base = { from: e.from, to: e.to, kind, arc: false, label: false }
    if (a.x === b.x) {
      const adjacent = Math.abs(b.y - a.y) === PITCH
      const x = a.x + BOX_W / 2 - (adjacent ? 0 : OFFSET)
      const down = b.y > a.y
      const sy = down ? a.y + a.h : a.y
      const ey = down ? b.y : b.y + b.h
      const p0: Marker = { x, y: sy }
      const p1: Marker = { x, y: ey }
      return { ...base, path: `M ${x} ${sy} L ${x} ${ey}`, mid: { x, y: (sy + ey) / 2 }, p0, p1 }
    }
    const right = b.x > a.x
    const sx = right ? a.x + a.w : a.x
    const ex = right ? b.x : b.x + b.w
    const sy = a.y + a.h / 2
    const ey = b.y + b.h / 2
    const mx = (sx + ex) / 2
    // a same-row edge is a straight line: its label sits just above the line, not on it
    const my = sy === ey ? sy - LABEL_LIFT : (sy + ey) / 2
    return { ...base, arc: true, path: `M ${sx} ${sy} C ${mx} ${sy}, ${mx} ${ey}, ${ex} ${ey}`, mid: { x: mx, y: my }, p0: { x: sx, y: sy }, p1: { x: ex, y: ey } }
  }

  private static size(count: number, rows: number, gap: number): { width: number; height: number } {
    const n = Math.max(1, count)
    const columns = Math.ceil(n / rows)
    return { width: FIRST_X + (BOX_W + gap) * (columns - 1) + BOX_W / 2 + SIDE, height: Math.min(n, rows) * PITCH + BOTTOM }
  }

  private static scaleOf(size: { width: number; height: number }, pane: { w: number; h: number }): number {
    return Math.min(pane.w / size.width, pane.h / size.height)
  }

  private static order(a: GraphNode, b: GraphNode): number {
    return a.position - b.position || b.count - a.count || GridLayout.text(a.id, b.id)
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
