import type { TaskProfile } from '../../../hooks/process/analysis/task-profiler'
import { ChainFolder } from './chain-folder'
import { FlowEdges } from './flow-edges'
import { FlowView } from './flow-view'
import { GridLayout } from './grid-layout'
import { Dom } from './dom'
import { SpineLayout, type Layout, type Marker, type Placed, type PlacedEdge } from './spine-layout'
import type { ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import type { ProcessConfig } from '../../../hooks/process/config'
import { EventFilter } from '../../../hooks/process/analysis/event-filter'
import { FlowGraph, type Detail, type Graph, type GraphEdge, type GraphNode } from '../../../hooks/process/analysis/flow-graph'
import type { Flag, FlagKind } from '../../../hooks/process/analysis/flags'
import { TraceBuilder, type Trace } from '../../../hooks/process/analysis/trace-builder'
import { Variants, type Variant } from '../../../hooks/process/analysis/variants'
import type { ProcessEvent } from '../../../hooks/process/event'
import { FlagsView } from './flags-view'

export interface ApplyTarget { cli: string; caseName: string; root: string }
/** `log`: every event of the sessions shown, when `events` is what the filters kept; event numbers count from it */
import type { AppliedRule } from '../../../hooks/process/analysis/rule-effect'

export interface ViewerData { applied?: AppliedRule[]; log?: ProcessEvent[]; events: ProcessEvent[]; config: ProcessConfig; dismissed?: string[]; apply?: ApplyTarget; sessionNames?: Record<string, string>; sessionBranches?: Record<string, string>; caseName?: string; profiles?: TaskProfile[] }
export interface ViewModel {
  graph: Graph
  variants: number
  members: Map<string, string[]>
  /** the variants that pass through each node, by node id */
  variantsOf: Map<string, Variant[]>
  /** the flags whose evidence belongs to each node, by node id */
  flagsOf: Map<string, Flag[]>
  /** the distinct high cost evidence events in each node, by node id */
  costly: Map<string, number>
  /** 1-based position of each event in the log, by event id */
  numbers: Map<string, number>
  /** folded layout: the members (before folding) of each folded node, by fold id */
  folded: Map<string, GraphNode[]>
  /** folded layout: the fold id of each node that belongs to a chain, folded or unfolded, by node id */
  chainOf: Map<string, string>
}
interface Mapping { shown: string; flagsOf: Map<string, Flag[]>; costly: Map<string, number>; variantsOf: Map<string, Variant[]> }
interface Analysis { events: ProcessEvent[]; mapper: ActivityMapper; flags: Flag[]; built: Graph; owner: Map<string, string>; variantList: Variant[]; mapping: Mapping | null }
interface Kept<T> { events: ProcessEvent[]; config: ProcessConfig; key: string; value: T }
interface Drawn { edge: PlacedEdge; path: string; mid: Marker }
interface Rect { x: number; y: number; w: number; h: number }

const EMPTY = 'No events yet.'
const NO_MATCH = 'No events match these filters.'
const LABEL_MAX = 22
const BOX_W = 150
const BOX_H = 44
const SIMPLE_TOP = 9
const SIMPLE_MAX = 12
const OTHER = 'other'
const LEGEND_BOTTOM = 26
const LEGEND_HEIGHT = 48
const LEGEND_TEXT_Y = 16
const LEGEND_FOLD_Y = 40
const LEGEND_FOLD_HEIGHT = 64
const BOARD = { w: 210, h: 56, radius: 6, label: 20, cardOffset: 6, loopX: 52, chevronX: 26 }
const BOARD_FILL = { fold: '#e6dcc3', line: '#9a8f80', ink: '#2d2926', muted: '#7a6f63', accent: '#2f4b6e', red: '#c8432b' }
const ROWS = { pitch: 110, top: 90, room: 40, min: 4, pane: 640, width: 1010, height: 700 }
const PANE_PAD = 48
const LEGEND_H = 88
const EDGE_LABEL_W = 110
const BRANCH_MAX = 4
const SELF_MIN = 3
const LABEL_STEPS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]
const SELF_LABEL = { w: 40, h: 14 }
const SELF_SHIFTS = [0, 14, -14, 28, -28, 42, -42]
const LEGEND_STEPS = 20
const EDGE_MIN = 1.5
const EDGE_MAX = 8
const DIM = '0.2'
const ARC_OPACITY = '0.5'
const PLATE = { w: 68, h: 16 }
const PAGE = '#f6f1e7'
const NODE = { fill: '#efe7d5', stroke: '#cdbfa3' }
const PROBLEM = { fill: '#f3dad0', stroke: '#c8432b' }
/** flags that colour a node red, besides a failed share of 10% or more; high cost needs half the node (see nodeStyle) */
const RED_FLAGS: FlagKind[] = ['rework', 'deviation']
const SELECTED = { fill: '#2f4b6e', stroke: 'none' }
// duration scale from the design guide: asagi → yamabuki → shu
const STOPS: [number, number, number][] = [[0x8f, 0xb8, 0xb0], [0xe3, 0xa7, 0x2f], [0xc8, 0x43, 0x2b]]

export class GraphView {
  // one analysis and one findings list are kept: a redraw or a click on a node reuses them
  private static scoped: Kept<Analysis> | null = null
  private static found: Kept<Flag[]> | null = null

  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): ViewModel {
    Dom.clear(into)
    const model = GraphView.model(this.state, this.data)
    if (model.graph.nodes.length === 0) {
      into.appendChild(Dom.el('p', { class: 'empty' }, this.data.events.length === 0 ? EMPTY : NO_MATCH))
      return model
    }
    if (this.state.layout === 'flow') {
      into.appendChild(new FlowView(this.state).draw(model))
      into.appendChild(GraphView.legendBar(Math.max(0, ...model.graph.edges.map((e) => e.meanMs)), false, FlowView.KEY))
      return model
    }
    const simple = this.state.detail === 'simple'
    const folded = this.state.layout === 'folded'
    const grid = folded ? GridLayout.fit(model.graph.nodes.length, GraphView.pane(into)) : { rows: GraphView.rows(into), gap: undefined }
    const layout = SpineLayout.place(model.graph, { maxSpine: simple ? SIMPLE_MAX : Infinity, rows: grid.rows, gap: grid.gap, folded, selected: this.state.selected })
    into.appendChild(this.canvas(model, layout, simple, folded))
    into.appendChild(GraphView.legendBar(Math.max(0, ...model.graph.edges.map((e) => e.meanMs)), folded))
    return model
  }

  /** The folded layout's rows per column: as many 110 px rows as the pane holds under the header, at least four. */
  static rows(into: HTMLElement): number {
    const pane = (into as unknown as { clientHeight?: number }).clientHeight || ROWS.pane
    return Math.max(ROWS.min, Math.floor((pane - ROWS.top - ROWS.room) / ROWS.pitch))
  }

  /** The folded layout's pane: its client size bounded safely so tall layouts cannot inflate folded sizing. */
  static pane(into: HTMLElement): { w: number; h: number } {
    const el = into as unknown as { clientWidth?: number; clientHeight?: number }
    const w = el.clientWidth ? el.clientWidth - PANE_PAD : ROWS.width
    const rawH = el.clientHeight ? el.clientHeight - PANE_PAD - LEGEND_H : ROWS.height
    const h = Math.max(400, Math.min(rawH, ROWS.height))
    return { w: Math.max(400, w), h }
  }

  static model(state: ViewState, data: ViewerData): ViewModel {
    const a = GraphView.analysis(state, data)
    const shaped = state.detail === 'simple' ? GraphView.simple(a.built) : a.built
    const graph = GraphView.prune(shaped, state.minEdgeShare)
    const key = graph.nodes.map((n) => n.id).join('\n')
    if (a.mapping === null || a.mapping.shown !== key) a.mapping = GraphView.mapping(a, graph, key)
    // the activity members and event numbers are only drawn for a selected node: build them then
    const selected = state.selected !== null
    const base = { variants: a.variantList.length, members: selected ? GraphView.members(a.events, a.mapper) : new Map(), numbers: selected ? GraphView.numbers(data.events, a.flags) : new Map() }
    if (state.layout !== 'folded') return { ...base, graph, variantsOf: a.mapping.variantsOf, flagsOf: a.mapping.flagsOf, costly: a.mapping.costly, folded: new Map(), chainOf: new Map() }
    return { ...base, ...GraphView.fold(state, graph, a.mapping, state.selected) }
  }

  /** Folds the chains of the graph; the per-node maps of the members are merged into each folded node. */
  private static fold(state: ViewState, graph: Graph, mapping: Mapping, selected: string | null): Omit<ViewModel, 'variants' | 'members' | 'numbers'> {
    const base = new Set([OTHER, ...graph.nodes.filter((n) => n.failed * 10 >= n.count).map((n) => n.id)])
    const reads = FlowEdges.chainLinks(graph)
    let result = ChainFolder.fold(graph, state.unfolded, base, reads)
    // a selected step splits the folded chain around it, but a step of an unfolded chain keeps that chain whole
    const chain = selected === null ? undefined : result.ofNode.get(selected)
    if (selected !== null && (chain === undefined || !state.unfolded.has(chain))) {
      result = ChainFolder.fold(graph, state.unfolded, new Set([...base, selected]), reads)
    }
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const folded = new Map<string, GraphNode[]>()
    for (const [id, members] of result.groups) {
      if (!state.unfolded.has(id)) folded.set(id, members.map((m) => byId.get(m)!))
    }
    const variantsOf = new Map<string, Variant[]>()
    const flagsOf = new Map<string, Flag[]>()
    const costly = new Map<string, number>()
    for (const n of result.graph.nodes) {
      const ids = (folded.get(n.id) ?? [n]).map((m) => m.id)
      variantsOf.set(n.id, [...new Set(ids.flatMap((id) => mapping.variantsOf.get(id) ?? []))])
      flagsOf.set(n.id, [...new Set(ids.flatMap((id) => mapping.flagsOf.get(id) ?? []))])
      if (ids.some((id) => mapping.costly.has(id))) costly.set(n.id, ids.reduce((sum, id) => sum + (mapping.costly.get(id) ?? 0), 0))
    }
    return { graph: result.graph, variantsOf, flagsOf, costly, folded, chainOf: result.ofNode }
  }

  /** Which flags and high cost events fall in each shown node, and the variants through each. */
  private static mapping(a: Analysis, graph: Graph, shown: string): Mapping {
    const shownIds = new Set(graph.nodes.map((n) => n.id))
    const flagsOf = new Map<string, Flag[]>()
    const costEvents = new Map<string, Set<string>>()
    for (const flag of a.flags) {
      const ids = new Set(flag.evidence.map((id) => GraphView.shownNode(a.owner.get(id), shownIds)).filter((id): id is string => id !== null))
      for (const id of ids) {
        const list = flagsOf.get(id)
        if (list === undefined) flagsOf.set(id, [flag])
        else list.push(flag)
      }
      if (flag.kind !== 'high_cost') continue
      for (const eventId of flag.evidence) {
        const id = GraphView.shownNode(a.owner.get(eventId), shownIds)
        if (id === null) continue
        const set = costEvents.get(id) ?? new Set<string>()
        costEvents.set(id, set.add(eventId))
      }
    }
    const costly = new Map([...costEvents].map(([id, set]) => [id, set.size]))
    const variantsOf = new Map(graph.nodes.map((n) => [n.id, a.variantList.filter((v) => v.path.includes(n.group))]))
    return { shown, flagsOf, costly, variantsOf }
  }

  /** The findings of the events under the run and filter, kept for the last events and config seen. */
  private static findings(state: ViewState, data: ViewerData, events: ProcessEvent[]): Flag[] {
    const key = JSON.stringify([state.run, state.filter])
    const have = GraphView.found
    if (have && have.events === data.events && have.config === data.config && have.key === key) return have.value
    const flags = FlagsView.findings(events, data.config)
    GraphView.found = { events: data.events, config: data.config, key, value: flags }
    return flags
  }

  /** The analysis of the scope (run, filter, level, merge, split, detail, expanded), kept for the last one seen. */
  private static analysis(state: ViewState, data: ViewerData): Analysis {
    const key = JSON.stringify([state.run, state.filter, state.level, state.merge, state.split, state.detail, state.layout === 'flow', [...state.expanded].sort()])
    const have = GraphView.scoped
    if (have && have.events === data.events && have.config === data.config && have.key === key) return have.value
    const { events, traces, mapper, detail } = GraphView.scope(state, data)
    const flags = GraphView.findings(state, data, events)
    const { graph: built, owner } = new FlowGraph(mapper, data.config).analyse(traces, detail, state.expanded, state.split, flags)
    const analysis: Analysis = { events, mapper, flags, built, owner, variantList: Variants.of(traces, mapper, 'group', true), mapping: null }
    GraphView.scoped = { events: data.events, config: data.config, key, value: analysis }
    return analysis
  }

  /** The events under the run and filter of the state, their traces, and the mapper and detail the graph uses. */
  private static scope(state: ViewState, data: ViewerData): { events: ProcessEvent[]; traces: Trace[]; mapper: ActivityMapper; detail: Detail } {
    const mapper = ActivityMapper.shared(data.config.mapping)
    const scoped = state.run === null ? data.events : data.events.filter((e) => e.run_id === state.run)
    const events = EventFilter.apply(scoped, state.filter)
    // the flow layout reads as the work itself; a stage marker is a note about it, not a step
    const work = state.layout === 'flow' ? events.filter((e) => e.event_type !== 'stage_move') : events
    const traces = TraceBuilder.build(work, state.level, state.merge)
    return { events, traces, mapper, detail: state.detail === 'all' ? 'step' : 'group' }
  }

  /** The events drawn in one graph node, in log order. */
  static nodeEvents(state: ViewState, data: ViewerData, nodeId: string): ProcessEvent[] {
    const { events, traces, mapper, detail } = GraphView.scope(state, data)
    const { owner } = new FlowGraph(mapper, data.config).analyse(traces, detail, state.expanded, state.split)
    return events.filter((e) => owner.get(e.id) === nodeId)
  }

  /** The log position of the events that flags point at, for the "event N" links. */
  private static numbers(events: ProcessEvent[], flags: Flag[]): Map<string, number> {
    const wanted = new Set(flags.flatMap((f) => f.evidence))
    const out = new Map<string, number>()
    events.forEach((e, i) => {
      if (wanted.has(e.id)) out.set(e.id, i + 1)
    })
    return out
  }

  /** The node an event is drawn in; events of hidden nodes are drawn in the collapsed node. */
  private static shownNode(id: string | undefined, shown: Set<string>): string | null {
    if (id === undefined) return null
    return shown.has(id) ? id : OTHER
  }

  /** 1809 -> 1,809; 38000 -> 38k, 2900000 -> 2.9M; below 10,000 the full number with separators. */
  static abbrev(n: number): string {
    if (n < 10000) return n.toLocaleString('en-US')
    if (n < 999500) return `${Math.round(n / 1000)}k`
    return `${(n / 1000000).toFixed(1)}M`
  }

  /** The distinct step names under each activity group, sorted. */
  static members(events: ProcessEvent[], mapper: ActivityMapper): Map<string, string[]> {
    const steps = new Map<string, Set<string>>()
    for (const e of events) {
      if (e.event_type.startsWith('session_')) continue
      const a = mapper.map(e)
      steps.set(a.group, (steps.get(a.group) ?? new Set<string>()).add(a.step))
    }
    return new Map([...steps].map(([group, set]) => [group, [...set].sort()]))
  }

  /**
   * Simple detail: the top nine nodes by traces plus every node with a failed or repeated step, at most 12.
   * The rest become one collapsed node; edges to or from it are summed, edges between hidden nodes are dropped.
   */
  static simple(graph: Graph): Graph {
    const problem = (n: GraphNode): boolean => n.failed > 0 || n.loops > 0
    const ranked = [...graph.nodes].sort((a, b) => b.traces - a.traces || b.count - a.count || GraphView.text(a.id, b.id))
    const probs = ranked.filter(problem).slice(0, SIMPLE_MAX)
    let keep = new Set([...ranked.slice(0, SIMPLE_TOP), ...probs].map((n) => n.id))
    if (keep.size > SIMPLE_MAX) keep = new Set([...probs, ...ranked].map((n) => n.id).slice(0, SIMPLE_MAX))
    const hidden = graph.nodes.filter((n) => !keep.has(n.id))
    if (hidden.length === 0) return graph
    const other = GraphView.collapsed(hidden)
    const map = (id: string): string => (keep.has(id) ? id : OTHER)
    const sums = new Map<string, GraphEdge>()
    for (const e of graph.edges) {
      const from = map(e.from)
      const to = map(e.to)
      if (from === OTHER && to === OTHER) continue
      const key = JSON.stringify([from, to])
      const have = sums.get(key)
      if (have === undefined) {
        sums.set(key, { from, to, count: e.count, meanMs: e.meanMs })
      } else {
        const count = have.count + e.count
        sums.set(key, { from, to, count, meanMs: (have.meanMs * have.count + e.meanMs * e.count) / count })
      }
    }
    return {
      nodes: [...graph.nodes.filter((n) => keep.has(n.id)), other],
      edges: [...sums.values()],
      traceCount: graph.traceCount,
    }
  }

  private static collapsed(hidden: GraphNode[]): GraphNode {
    const count = hidden.reduce((s, n) => s + n.count, 0)
    const weighted = (pick: (n: GraphNode) => number): number => hidden.reduce((s, n) => s + pick(n) * n.count, 0) / Math.max(1, count)
    return {
      id: OTHER,
      label: `${hidden.length} other activities`,
      group: OTHER,
      count,
      traces: hidden.reduce((s, n) => s + n.traces, 0),
      meanMs: weighted((n) => n.meanMs),
      position: weighted((n) => n.position),
      tokens: hidden.reduce((s, n) => s + n.tokens, 0),
      tokensOut: hidden.reduce((s, n) => s + n.tokensOut, 0),
      failed: hidden.reduce((s, n) => s + n.failed, 0),
      loops: hidden.reduce((s, n) => s + n.loops, 0),
      idleWaits: hidden.reduce((s, n) => s + n.idleWaits, 0),
      flagged: [...new Set(hidden.flatMap((n) => n.flagged))],
      intents: [],
      intentEvents: [],
    }
  }

  /**
   * Drops non-self edges below `share` of the largest non-self edge count, except each node's strongest
   * outgoing and strongest incoming non-self edge. Self-loops are always kept. Nodes stay, even with no edges left.
   */
  static prune(graph: Graph, share: number): Graph {
    const others = graph.edges.filter((e) => e.from !== e.to)
    const max = Math.max(0, ...others.map((e) => e.count))
    const kept = new Set([...GraphView.strongest(others, (e) => e.from), ...GraphView.strongest(others, (e) => e.to)])
    return { ...graph, edges: graph.edges.filter((e) => e.from === e.to || e.count >= share * max || kept.has(e)) }
  }

  /** The strongest edge per key; on a tie the earlier edge wins. */
  private static strongest(edges: GraphEdge[], key: (e: GraphEdge) => string): GraphEdge[] {
    const best = new Map<string, GraphEdge>()
    for (const e of edges) {
      const have = best.get(key(e))
      if (have === undefined || e.count > have.count) best.set(key(e), e)
    }
    return [...best.values()]
  }

  /** Shows runs of `_` as a space; other text is unchanged. */
  static words(text: string): string {
    return text.replace(/_+/g, ' ')
  }

  static duration(ms: number): string {
    if (ms < 1000) return `${Math.round(ms)} ms`
    if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`
    return `${Math.floor(ms / 60000)} m ${Math.round((ms % 60000) / 1000)} s`
  }

  /**
   * Simple detail: spine-to-next-spine edges, the loop brackets, the strongest side branches (at most four)
   * and self-loops from 3 up. Straight lines only. Edge labels slide along their edge until they clear
   * every node and every label already placed.
   */
  static simpleEdges(edges: PlacedEdge[], nodes: Placed[], countOf: (e: PlacedEdge) => number): Drawn[] {
    const straight = (edge: PlacedEdge): Drawn => ({ edge, path: `M ${edge.p0.x} ${edge.p0.y} L ${edge.p1.x} ${edge.p1.y}`, mid: edge.mid })
    const spine = edges.filter((e) => e.kind === 'spine').map(straight)
    const branch = edges.filter((e) => e.kind === 'branch').sort((a, b) => countOf(b) - countOf(a)).slice(0, BRANCH_MAX).map(straight)
    const taken: Rect[] = []
    const lines = [...spine, ...branch].map((d) => {
      const mid = GraphView.clearSpot(d.edge, nodes, taken)
      taken.push(GraphView.plate(mid))
      return { ...d, mid }
    })
    const loops = edges.filter((e) => e.kind === 'loop').map((edge) => ({ edge, path: edge.path, mid: edge.mid }))
    const selfs = edges.filter((e) => e.kind === 'self' && countOf(e) >= SELF_MIN).map((edge) => {
      const clear = (m: Marker): boolean => !taken.some((t) => GraphView.overlap(GraphView.selfBox(m), t)) && !nodes.some((n) => GraphView.overlap(GraphView.selfBox(m), n))
      const mid = SELF_SHIFTS.map((dy) => ({ x: edge.mid.x, y: edge.mid.y + dy })).find(clear) ?? edge.mid
      taken.push(GraphView.selfBox(mid))
      return { edge, path: edge.path, mid }
    })
    return [...lines, ...loops, ...selfs]
  }

  /** The first label position along a straight edge that overlaps no node and no placed label. */
  private static clearSpot(edge: PlacedEdge, nodes: Placed[], taken: Rect[]): Marker {
    const at = (t: number): Marker => ({ x: edge.p0.x + (edge.p1.x - edge.p0.x) * t, y: edge.p0.y + (edge.p1.y - edge.p0.y) * t })
    for (const t of LABEL_STEPS) {
      const m = at(t)
      const box = GraphView.plate(m)
      if (!nodes.some((n) => GraphView.overlap(box, n)) && !taken.some((r) => GraphView.overlap(box, r))) return m
    }
    return at(0.5)
  }

  private static plate(m: Marker): Rect {
    return { x: m.x - PLATE.w / 2, y: m.y - PLATE.h / 2, w: PLATE.w, h: PLATE.h }
  }

  private static selfBox(m: Marker): Rect {
    return { x: m.x - 2, y: m.y - SELF_LABEL.h / 2, w: SELF_LABEL.w, h: SELF_LABEL.h }
  }

  private static overlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  }

  private canvas(model: ViewModel, layout: Layout, simple: boolean, folded: boolean): SVGElement {
    const { graph, costly } = model
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const maxCount = Math.max(0, ...graph.edges.map((e) => e.count))
    const maxEdgeMs = Math.max(0, ...graph.edges.map((e) => e.meanMs))
    const bottom = Math.max(0, ...layout.nodes.map((n) => n.y + n.h))
    const height = folded ? layout.height : bottom + LEGEND_BOTTOM
    const svg = Dom.svg('svg', { class: 'graph-svg', width: String(layout.width), height: String(height), viewBox: `0 0 ${layout.width} ${height}`, preserveAspectRatio: 'xMidYMin meet' })
    svg.appendChild(GraphView.defs())
    svg.addEventListener('click', () => this.state.set({ selected: null, selectedVariant: null }))
    const path = this.state.selectedVariant
    if (layout.start) svg.appendChild(Dom.svg('circle', { cx: String(layout.start.x), cy: String(layout.start.y), r: '10', fill: '#6f8240', class: 'marker' }))
    if (layout.end) svg.appendChild(Dom.svg('circle', { cx: String(layout.end.x), cy: String(layout.end.y), r: '10', fill: '#9a8f80', class: 'marker' }))
    const countOf = (edge: PlacedEdge): number => graph.edges.find((x) => x.from === edge.from && x.to === edge.to)!.count
    const drawn: Drawn[] = simple && !folded
      ? GraphView.simpleEdges(layout.edges, layout.nodes, countOf)
      : layout.edges.map((edge) => ({ edge, path: edge.path, mid: edge.mid }))
    if (folded) {
      for (const edge of layout.edges) svg.appendChild(this.gridEdge(graph, edge, maxCount, maxEdgeMs))
    }
    for (const { edge, path: d, mid } of folded ? [] : drawn) {
      const e = graph.edges.find((x) => x.from === edge.from && x.to === edge.to)!
      const share = maxCount === 0 ? 0 : e.count / maxCount
      const width = EDGE_MIN + (EDGE_MAX - EDGE_MIN) * share
      const colour = GraphView.colour(maxEdgeMs === 0 ? 0 : e.meanMs / maxEdgeMs)
      const dim = path !== null && !GraphView.onPath(path, e.from, e.to)
      const opacity = dim ? DIM : edge.arc ? ARC_OPACITY : null
      const attrs = { d, fill: 'none', stroke: colour, 'stroke-width': String(width), class: 'edge', ...(e.from === e.to ? {} : { 'marker-end': 'url(#arrow)' }) }
      svg.appendChild(Dom.svg('path', { ...attrs, ...(opacity ? { opacity } : {}) }))
      svg.appendChild(folded ? GraphView.foldedEdgeLabel(e, mid, dim, layout.width) : GraphView.edgeLabel(e, mid, dim))
    }
    for (const p of layout.nodes) {
      const n = byId.get(p.id)!
      const dimmed = path !== null && !path.includes(n.id)
      const steps = model.folded.get(n.id)?.length ?? 0
      svg.appendChild(folded ? this.board(n, p, dimmed, costly.get(n.id) ?? 0, steps) : this.node(n, p.x, p.y, dimmed, costly.get(n.id) ?? 0))
    }
    return svg
  }

  /**
   * A folded layout edge: width by count, colour by mean duration. The selected node's edges are highlighted;
   * when a node is selected the other drawn edges fade to 20%. Only flow and selected edges carry a label.
   */
  private gridEdge(graph: Graph, edge: PlacedEdge, maxCount: number, maxEdgeMs: number): SVGElement {
    const e = graph.edges.find((x) => x.from === edge.from && x.to === edge.to)!
    const share = maxCount === 0 ? 0 : e.count / maxCount
    const chosen = edge.kind === 'selected'
    const fade = edge.kind === 'base' && this.state.selected !== null
    const attrs = {
      d: edge.path,
      fill: 'none',
      stroke: chosen ? BOARD_FILL.accent : GraphView.colour(maxEdgeMs === 0 ? 0 : e.meanMs / maxEdgeMs),
      'stroke-width': chosen ? '2' : String(EDGE_MIN + (EDGE_MAX - EDGE_MIN) * share),
      class: 'edge',
      'marker-end': 'url(#arrow)',
    }
    const group = Dom.svg('g', { class: 'grid-edge', ...(fade ? { opacity: DIM } : {}) })
    group.appendChild(Dom.svg('path', attrs))
    if (edge.label) {
      const text = Dom.svg('text', { x: String(edge.mid.x), y: String(edge.mid.y + 4), 'text-anchor': 'middle', 'font-size': '11', fill: BOARD_FILL.muted, stroke: PAGE, 'stroke-width': '4', 'paint-order': 'stroke', class: 'edge-count' })
      text.textContent = `${e.count} · ${GraphView.duration(e.meanMs)}`
      group.appendChild(text)
    }
    return group
  }

  /** Folded layout label: count · mean duration, 11 px, beside the edge (left of it when the right would leave the graph). */
  private static foldedEdgeLabel(e: GraphEdge, mid: Marker, dim: boolean, width: number): SVGElement {
    if (e.from === e.to) return GraphView.edgeLabel(e, mid, dim)
    const group = Dom.svg('g', { class: 'edge-label', ...(dim ? { opacity: DIM } : {}) })
    const right = mid.x + 10 + EDGE_LABEL_W <= width
    const text = Dom.svg('text', { x: String(right ? mid.x + 10 : mid.x - 10), y: String(mid.y + 4), 'text-anchor': right ? 'start' : 'end', 'font-size': '11', fill: BOARD_FILL.muted, class: 'edge-count' })
    text.textContent = `${e.count} · ${GraphView.duration(e.meanMs)}`
    group.appendChild(text)
    return group
  }

  /**
   * Folded layout node: 210 by 56, label at +14,+8, sub line at +14,+30. A folded chain has a card behind it,
   * a chevron and `<n> steps folded`; a loop shows as a red `↻ n` badge.
   */
  private board(n: GraphNode, p: Placed, dim: boolean, costly: number, steps: number): SVGElement {
    const selected = this.state.selected === n.id
    const style = GraphView.nodeStyle(n, selected, costly)
    const g = Dom.svg('g', { class: selected ? 'node selected' : 'node', 'data-node': n.id, transform: `translate(${p.x} ${p.y})`, ...(dim ? { opacity: DIM } : {}) })
    const title = Dom.svg('title', {})
    title.textContent = GraphView.caps(GraphView.words(n.label))
    g.appendChild(title)
    if (steps > 0) g.appendChild(Dom.svg('rect', { x: String(BOARD.cardOffset), y: String(BOARD.cardOffset), width: String(p.w), height: String(p.h), rx: String(BOARD.radius), fill: BOARD_FILL.fold, stroke: NODE.stroke, class: 'fold-card' }))
    g.appendChild(Dom.svg('rect', { x: '0', y: '0', width: String(p.w), height: String(p.h), rx: String(BOARD.radius), fill: style.fill, stroke: style.stroke, class: 'node-box' }))
    const label = Dom.svg('text', { x: '14', y: '8', 'dominant-baseline': 'hanging', 'font-size': '14', 'font-weight': '600', fill: BOARD_FILL.ink, class: 'node-label' })
    label.textContent = GraphView.cutTo(GraphView.caps(GraphView.words(n.label)), BOARD.label)
    g.appendChild(label)
    const sub = Dom.svg('text', { x: '14', y: '30', 'dominant-baseline': 'hanging', 'font-size': '12', fill: BOARD_FILL.muted, class: 'node-sub' })
    sub.textContent = steps > 0 ? `${steps} steps folded` : n.loops > 0 ? `${GraphView.abbrev(n.count)} events` : `${GraphView.abbrev(n.count)} · ${GraphView.duration(n.meanMs)}`
    g.appendChild(sub)
    if (n.loops > 0) {
      const badge = Dom.svg('text', { x: String(p.w - BOARD.loopX), y: '30', 'dominant-baseline': 'hanging', 'font-size': '12', 'font-weight': '600', fill: BOARD_FILL.red, class: 'loop-badge' })
      badge.textContent = `↻ ${n.loops}`
      g.appendChild(badge)
    }
    if (steps > 0) {
      const chevron = Dom.svg('text', { x: String(p.w - BOARD.chevronX), y: '16', 'dominant-baseline': 'hanging', 'font-size': '16', 'font-weight': '600', fill: BOARD_FILL.accent, class: 'fold-chevron' })
      chevron.textContent = '▸'
      g.appendChild(chevron)
    }
    g.addEventListener('click', (e) => {
      e.stopPropagation()
      if (n.id === OTHER) return this.state.set({ detail: 'expanded' })
      this.state.set({ selected: n.id })
    })
    return g
  }

  private static edgeLabel(e: GraphEdge, mid: { x: number; y: number }, dim: boolean): SVGElement {
    const group = Dom.svg('g', { class: 'edge-label', ...(dim ? { opacity: DIM } : {}) })
    if (e.from === e.to) {
      const text = Dom.svg('text', { x: String(mid.x), y: String(mid.y + 4), class: 'edge-count' })
      text.textContent = `↻ ${e.count}`
      group.appendChild(text)
      return group
    }
    group.appendChild(Dom.svg('rect', { x: String(mid.x - PLATE.w / 2), y: String(mid.y - PLATE.h / 2), width: String(PLATE.w), height: String(PLATE.h), fill: PAGE, class: 'plate' }))
    const text = Dom.svg('text', { x: String(mid.x), y: String(mid.y + 4), 'text-anchor': 'middle', class: 'edge-count' })
    text.textContent = `${e.count} · ${GraphView.duration(e.meanMs)}`
    group.appendChild(text)
    return group
  }

  private static defs(): SVGElement {
    const defs = Dom.svg('defs', {})
    const marker = Dom.svg('marker', { id: 'arrow', viewBox: '0 0 8 8', refX: '7', refY: '4', markerWidth: '8', markerHeight: '8', markerUnits: 'userSpaceOnUse', orient: 'auto' })
    marker.appendChild(Dom.svg('path', { d: 'M 0 0 L 8 4 L 0 8 z', fill: '#7a6f63' }))
    defs.appendChild(marker)
    return defs
  }

  /** the legend sits outside the scaled graph, pinned to the bottom of its pane */
  private static legendBar(maxEdgeMs: number, folded = false, caption?: string): HTMLElement {
    const svg = Dom.svg('svg', { class: 'legend-svg', width: '100%', height: String(folded ? LEGEND_FOLD_HEIGHT : LEGEND_HEIGHT) })
    if (folded) svg.appendChild(GraphView.foldLegend())
    svg.appendChild(GraphView.legend(maxEdgeMs, folded ? LEGEND_FOLD_Y : LEGEND_TEXT_Y, caption))
    return Dom.el('div', { class: 'legend-bar' }, svg as unknown as HTMLElement)
  }

  /** Step, folded group and mostly-failures swatches in the folded layout. */
  private static foldLegend(): SVGElement {
    const g = Dom.svg('g', { class: 'legend' })
    const items: [string, number, string, string][] = [['Step', 24, NODE.fill, NODE.stroke], ['Folded group, click ▸ to open', 110, BOARD_FILL.fold, NODE.stroke], ['Mostly failures', 340, PROBLEM.fill, PROBLEM.stroke]]
    for (const [label, x, fill, stroke] of items) {
      g.appendChild(Dom.svg('rect', { x: String(x), y: '8', width: '8', height: '8', rx: '2', fill, stroke, class: 'key-swatch' }))
      const text = Dom.svg('text', { x: String(x + 14), y: String(LEGEND_TEXT_Y), class: 'legend-text' })
      text.textContent = label
      g.appendChild(text)
    }
    return g
  }

  /** "Edge width = how often · colour = average duration" with a 20-step ramp from instant to the real max. */
  private static legend(maxEdgeMs: number, y: number, text = 'Edge width = how often  ·  colour = average duration'): SVGElement {
    const g = Dom.svg('g', { class: 'legend' })
    const caption = Dom.svg('text', { x: '24', y: String(y), class: 'legend-text' })
    caption.textContent = text
    g.appendChild(caption)
    const instant = Dom.svg('text', { x: '24', y: String(y + 22), class: 'legend-text' })
    instant.textContent = 'instant'
    g.appendChild(instant)
    for (let i = 0; i < LEGEND_STEPS; i++) {
      g.appendChild(Dom.svg('rect', { x: String(90 + i * 9), y: String(y + 12), width: '8', height: '10', fill: GraphView.colour(i / (LEGEND_STEPS - 1)), class: 'swatch' }))
    }
    const max = Dom.svg('text', { x: String(90 + LEGEND_STEPS * 9 + 8), y: String(y + 22), class: 'legend-text' })
    max.textContent = GraphView.duration(maxEdgeMs)
    g.appendChild(max)
    return g
  }

  private node(n: GraphNode, x: number, y: number, dim: boolean, costly: number): SVGElement {
    const selected = this.state.selected === n.id
    const style = GraphView.nodeStyle(n, selected, costly)
    const g = Dom.svg('g', { class: selected ? 'node selected' : 'node', 'data-node': n.id, transform: `translate(${x} ${y})`, ...(dim ? { opacity: DIM } : {}) })
    const title = Dom.svg('title', {})
    title.textContent = GraphView.caps(GraphView.words(n.label))
    const box = Dom.svg('rect', { x: '0', y: '0', width: String(BOX_W), height: String(BOX_H), rx: '8', fill: style.fill, stroke: style.stroke, class: 'node-box' })
    const label = Dom.svg('text', { x: String(BOX_W / 2), y: '27', 'text-anchor': 'middle', class: 'node-label' })
    label.textContent = GraphView.cut(GraphView.caps(GraphView.words(n.label)))
    const count = Dom.svg('text', { x: String(BOX_W - 40), y: '-18', class: 'node-count' })
    count.textContent = String(n.count)
    g.appendChild(title)
    g.appendChild(box)
    g.appendChild(label)
    g.appendChild(count)
    g.addEventListener('click', (e) => {
      e.stopPropagation()
      if (n.id === OTHER) return this.state.set({ detail: 'expanded' })
      this.state.set({ selected: n.id })
    })
    return g
  }

  /**
   * Selected: accent. Red when 10% or more of the node's events failed, when a rework or deviation flag points at it,
   * or when at least half its events are evidence of a high cost flag (`costly`). Loops never colour a node.
   */
  static nodeStyle(n: GraphNode, selected: boolean, costly = 0): { fill: string; stroke: string } {
    if (selected) return SELECTED
    const problem = (n.failed > 0 && n.failed * 10 >= n.count) || n.flagged.some((k) => RED_FLAGS.includes(k)) || (costly > 0 && costly * 2 >= n.count)
    return problem ? PROBLEM : NODE
  }

  private static onPath(path: string[], from: string, to: string): boolean {
    // repeats are left out of a path, so a step's loop onto itself belongs to any path through it
    if (from === to) return path.includes(from)
    return path.some((id, i) => i > 0 && id === to && path[i - 1] === from)
  }

  /** a node's label as it is shown */
  static name(label: string): string {
    return GraphView.caps(GraphView.words(label))
  }

  private static caps(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1)
  }

  private static cut(text: string): string {
    return GraphView.cutTo(text, LABEL_MAX)
  }

  private static cutTo(text: string, max: number): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }

  static colour(ratio: number): string {
    const r = Math.min(1, Math.max(0, ratio))
    const seg = r < 0.5 ? 0 : 1
    const t = r < 0.5 ? r * 2 : (r - 0.5) * 2
    const a = STOPS[seg]
    const b = STOPS[seg + 1]
    return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')
  }
}
