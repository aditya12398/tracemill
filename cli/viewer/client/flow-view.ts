import { Dom } from './dom'
import { FlowLayout, type FlowDrawing, type FlowEdge } from './flow-layout'
import { GraphView, type ViewModel } from './graph-view'
import type { Placed } from './spine-layout'
import type { ViewState } from './state'
import type { GraphEdge, GraphNode } from '../../../hooks/process/analysis/flow-graph'

const INK = '#2d2926'
const MUTED = '#7a6f63'
const ACCENT = '#2f4b6e'
const RED = '#c8432b'
const PAGE = '#f6f1e7'
const START = '#6f8240'
const END = '#9a8f80'
const SPINE = '#cdbfa3'
const DIM = '0.18'
const OTHER = 'other'
const LABEL_MAX = 30
const PILL = { w: 96, h: 26 }
const EDGE_MIN = 1.5
const EDGE_MAX = 7

/** Draws the flow layout: the graph read top to bottom. */
export class FlowView {
  static readonly KEY = 'Down = next step  ·  dashed = goes back  ·  width = how often  ·  colour = time between'

  constructor(private readonly state: ViewState) {}

  draw(model: ViewModel): SVGElement {
    const drawing = FlowLayout.place(model.graph, this.state.selected)
    const { width, height } = drawing
    // natural size, shrunk only when the pane is narrower: a tall graph scrolls and its text stays readable
    const svg = Dom.svg('svg', { class: 'graph-svg flow', width: String(width), height: String(height), viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'xMidYMin meet' })
    svg.appendChild(FlowView.arrows())
    svg.addEventListener('click', () => this.state.set({ selected: null, selectedVariant: null }))
    this.ends(svg, drawing)
    const byId = new Map(model.graph.nodes.map((n) => [n.id, n]))
    const max = { count: Math.max(1, ...model.graph.edges.map((e) => e.count)), ms: Math.max(0, ...model.graph.edges.map((e) => e.meanMs)) }
    for (const edge of drawing.edges) svg.appendChild(this.edge(edge, model.graph.edges.find((e) => e.from === edge.from && e.to === edge.to)!, byId, max))
    for (const place of drawing.nodes) {
      const n = byId.get(place.id)!
      const self = model.graph.edges.find((e) => e.from === n.id && e.to === n.id)
      svg.appendChild(this.node(n, place, model.costly.get(n.id) ?? 0, self?.count ?? 0))
    }
    return svg
  }

  private ends(svg: SVGElement, d: FlowDrawing): void {
    const first = d.nodes[0]
    const last = d.nodes[d.nodes.length - 1]
    for (const [from, to] of [[d.start.y, first.y], [last.y + last.h, d.end.y]]) {
      svg.appendChild(Dom.svg('path', { d: `M ${d.start.x} ${from} L ${d.start.x} ${to}`, stroke: SPINE, 'stroke-width': '1.5', 'stroke-dasharray': '2 4', fill: 'none' }))
    }
    for (const [label, at, fill] of [['Start', d.start, START], ['End', d.end, END]] as const) {
      svg.appendChild(Dom.svg('rect', { x: String(at.x - PILL.w / 2), y: String(at.y - PILL.h / 2), width: String(PILL.w), height: String(PILL.h), rx: String(PILL.h / 2), fill, class: 'flow-pill' }))
      svg.appendChild(FlowView.text(label, { x: String(at.x), y: String(at.y + 4), 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', fill: PAGE }))
    }
  }

  private edge(edge: FlowEdge, e: GraphEdge, byId: Map<string, GraphNode>, max: { count: number; ms: number }): SVGElement {
    const path = this.state.selectedVariant
    const onPath = path === null || path.some((id, i) => i > 0 && id === edge.to && path[i - 1] === edge.from)
    const fade = !onPath || (this.state.selected !== null && !edge.highlighted)
    const back = edge.kind === 'back'
    const stroke = edge.highlighted ? ACCENT : back ? RED : GraphView.colour(max.ms === 0 ? 0 : e.meanMs / max.ms)
    const group = Dom.svg('g', { class: `flow-edge flow-${edge.kind}`, ...(fade ? { opacity: DIM } : {}) })
    const wait = e.meanMs >= 1 ? ` · ${GraphView.duration(e.meanMs)} between` : ''
    group.appendChild(FlowView.title(`${GraphView.name(byId.get(edge.from)!.label)} → ${GraphView.name(byId.get(edge.to)!.label)}: ${e.count}${wait}`))
    group.appendChild(Dom.svg('path', {
      d: edge.path,
      fill: 'none',
      stroke,
      'stroke-width': String(EDGE_MIN + (EDGE_MAX - EDGE_MIN) * (e.count / max.count)),
      'stroke-linejoin': 'round',
      'marker-end': 'url(#flow-arrow)',
      ...(back ? { 'stroke-dasharray': '7 5' } : {}),
    }))
    group.appendChild(FlowView.text(back ? `↑ ${GraphView.abbrev(e.count)}` : GraphView.abbrev(e.count), {
      x: String(edge.label.x), y: String(edge.label.y), 'text-anchor': edge.kind === 'skip' ? 'end' : 'start', 'font-size': '11',
      fill: back ? RED : MUTED, stroke: PAGE, 'stroke-width': '4', 'paint-order': 'stroke', class: 'edge-count',
    }))
    return group
  }

  /** name on the first line; how often and how long on the second, with failures and loops at its right end */
  private node(n: GraphNode, p: Placed, costly: number, repeats: number): SVGElement {
    const selected = this.state.selected === n.id
    const path = this.state.selectedVariant
    const dim = path !== null && !path.includes(n.id)
    const style = GraphView.nodeStyle(n, selected, costly)
    const g = Dom.svg('g', { class: selected ? 'node selected' : 'node', 'data-node': n.id, transform: `translate(${p.x} ${p.y})`, tabindex: '0', ...(dim ? { opacity: DIM } : {}) })
    const name = GraphView.name(n.label)
    g.appendChild(FlowView.title(repeats > 0 ? `${name}: followed by itself ${repeats} times` : name))
    g.appendChild(Dom.svg('rect', { x: '0', y: '0', width: String(p.w), height: String(p.h), rx: '8', fill: style.fill, stroke: style.stroke, class: 'node-box' }))
    g.appendChild(FlowView.text(name.length > LABEL_MAX ? `${name.slice(0, LABEL_MAX - 1)}…` : name, { x: '14', y: '23', 'font-size': '14', 'font-weight': '600', fill: INK, class: 'node-label' }))
    const time = n.meanMs >= 1 ? ` · ${GraphView.duration(n.meanMs)} each` : ''
    g.appendChild(FlowView.text(`${GraphView.abbrev(n.count)} ${n.count === 1 ? 'event' : 'events'}${time}`, { x: '14', y: '43', 'font-size': '12', fill: MUTED, class: 'node-sub' }))
    const trouble = [n.failed > 0 ? `✕ ${n.failed}` : '', n.loops > 0 ? `↻ ${n.loops}` : ''].filter(Boolean).join('  ')
    if (trouble) g.appendChild(FlowView.text(trouble, { x: String(p.w - 14), y: '43', 'text-anchor': 'end', 'font-size': '12', 'font-weight': '600', fill: RED, class: 'node-trouble' }))
    const pick = (e: { stopPropagation(): void }): void => {
      e.stopPropagation()
      if (n.id === OTHER) return this.state.set({ detail: 'expanded' })
      this.state.set({ selected: this.state.selected === n.id ? null : n.id })
    }
    g.addEventListener('click', pick)
    g.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') pick(e)
    })
    return g
  }

  private static arrows(): SVGElement {
    const defs = Dom.svg('defs', {})
    // the head takes the colour of its line where the browser allows it
    const marker = Dom.svg('marker', { id: 'flow-arrow', viewBox: '0 0 8 8', refX: '7', refY: '4', markerWidth: '9', markerHeight: '9', markerUnits: 'userSpaceOnUse', orient: 'auto' })
    marker.appendChild(Dom.svg('path', { d: 'M 0 0 L 8 4 L 0 8 z', fill: MUTED }))
    defs.appendChild(marker)
    return defs
  }

  private static title(text: string): SVGElement {
    const el = Dom.svg('title', {})
    el.textContent = text
    return el
  }

  private static text(value: string, attrs: Record<string, string>): SVGElement {
    const el = Dom.svg('text', attrs)
    el.textContent = value
    return el
  }
}
