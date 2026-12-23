import type { Fact, FactId } from '../facts/fact'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { FactWords } from './words/fact-words'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { Motion } from './ui/motion'
import { OVERVIEW_V1_WORDS as W } from './words/overview-v1-words'
import { WorkFlowModel, type FlowStepSummary, type WorkFlowData } from './work-flow-model'

type FlowEdge = WorkFlowData['edges'][number]

interface PlacedStep {
  step: FlowStepSummary
  /** left edge of the step's slot; its node is centred at x + BOX_W / 2 */
  x: number
  inLoop: boolean
  /** node radius: bigger means the step happens more often */
  r: number
}

interface PlacedArc {
  edge: FlowEdge
  d: string
  apexX: number
  apexY: number
  /** where the label sits: beside its own arc, clear of every other one */
  labelX: number
  labelY: number
  label: string
  width: number
  length: number
  /** a forward step that skips over a neighbour, drawn above in the forward colour, never a go-back */
  forward?: boolean
}

interface Reveal {
  /** elements to draw, in order */
  el: SVGElement
  length: number
  label?: SVGElement
}

const VIEW_W = 1376
const VIEW_H = 344 // room for the loop bracket and its label under the lowest text line of a loop step
const BOX_W = 150
const BOX_H = 58
const BOX_Y = 170
const MAX_PITCH = 230
const MIN_W = 2
const MAX_W = 6
const TOP_PAD = 22
const ARC_BASE = 34
const ARC_SPAN = 22
const ARC_LEVEL = 22
const LABEL_W = 92
const LABEL_H = 16
const PLAY_MS = 1200
const NODE_MIN_R = 10
/** about the line's draw-in time, so the arrowhead lands as the line arrives */
const MARKER_DELAY_MS = 300
const ARROW_FWD = 'tm-ofs-arrow-fwd'
const ARROW_BACK = 'tm-ofs-arrow-back'
const ARROW_SKIP = 'tm-ofs-arrow-skip'
const CY = BOX_Y + BOX_H / 2
/** the bracket sits this far under the lowest text line of the loop's steps */
const BRACKET_GAP = 12
const CHAR_W = 7.3
/** where along an arc its label may sit, the top first */
const LABEL_SPOTS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]
const NODE_SPAN_R = 15
/** flowing dots per forward edge at most, and how long one takes to cross */
const MAX_FLOW = 3
const FLOW_S = 2.4

/** The Flow graph condensed to one horizontal row of steps with arcs for going back. */
export class OverviewFlowStrip {
  static render(data: WorkFlowData, ctx: PageContext): HTMLElement {
    const wrap = Dom.el('div', { class: 'tm-ofs' })
    if (data.steps.length < 2) return wrap

    const placed = OverviewFlowStrip.place(data)
    const index = new Map(placed.map((p, i) => [p.step.id, i]))
    const forward = data.edges.filter((e) => !e.back && (index.get(e.to) ?? -9) - (index.get(e.from) ?? 0) === 1)
    const backs = OverviewFlowStrip.keptBacks(data, index)
    // a step no drawn line reaches says what it usually follows, so it never looks cut off
    // one source with Work (WorkFlowModel.usuallyAfter), so both pages name the same step
    const after = WorkFlowModel.usuallyAfter(data)
    const maxCount = Math.max(1, ...data.edges.map((e) => e.count))
    // a step fed only from further back gets its own forward curve from that step, laid out with the go-backs so none cross
    const skips: FlowEdge[] = [...after].filter(([to, from]) => index.has(to) && index.has(from) && (index.get(from) as number) < (index.get(to) as number))
      .map(([to, from]) => data.edges.find((e) => !e.back && e.from === from && e.to === to)!)
      .filter((e) => e !== undefined)
    const arcs = OverviewFlowStrip.arcs([...backs, ...skips], placed, index, maxCount, new Set(skips))

    // crop the empty sky: start the view just above the highest arc label (or the loop band when there are no arcs)
    const top = Math.max(0, Math.min(BOX_Y - 40, ...arcs.map((a) => a.apexY - LABEL_H - 4)))
    const svg = Dom.svg('svg', {
      class: 'tm-ofs-svg',
      viewBox: `0 ${top} ${VIEW_W} ${VIEW_H - top}`,
      role: 'group',
      'aria-label': W.stripAria,
    })
    const reveals: Reveal[] = []
    const animate = !Motion.reduced()
    // static arrowheads at the end of every edge, so direction reads without motion too
    const marker = (id: string, cls: string): SVGElement => {
      const m = Dom.svg('marker', { id, viewBox: '0 0 10 10', refX: '8', refY: '5', markerWidth: '7', markerHeight: '7', markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' })
      m.appendChild(Dom.svg('path', { d: 'M 0 0 L 10 5 L 0 10 Z', class: cls }))
      return m
    }
    const defs = Dom.svg('defs', {})
    defs.appendChild(marker(ARROW_FWD, 'tm-ofs-arrow fwd'))
    defs.appendChild(marker(ARROW_BACK, 'tm-ofs-arrow back'))
    defs.appendChild(marker(ARROW_SKIP, 'tm-ofs-arrow skip'))
    svg.appendChild(defs)

    // the lowest text under a loop step: its meta line, then "usually after", then why it is red
    const lowest = Math.max(...placed.filter((p) => p.inLoop).map((p) => {
      let y = CY + 64
      if (after.has(p.step.id)) y = CY + 80
      if (WorkFlowModel.isProblem(p.step)) y = after.has(p.step.id) ? CY + 96 : CY + 80
      return y
    }), CY + 64)
    OverviewFlowStrip.drawBand(svg, data, placed, lowest + BRACKET_GAP)
    for (const e of forward) reveals.push(OverviewFlowStrip.drawForward(svg, e, placed, index, maxCount))
    for (const arc of arcs) reveals.push(OverviewFlowStrip.drawArc(svg, arc))

    const tip = Dom.el('span', { class: 'tm-hover-tip tm-ofs-tip', role: 'tooltip', hidden: '' })
    placed.forEach((p, i) => {
      const node = OverviewFlowStrip.drawBox(p, tip, ctx, top, after.get(p.step.id) ?? null)
      // nodes pop in left to right (CSS, off under reduced motion)
      node.setAttribute('style', `--i: ${i}`)
      svg.appendChild(node)
    })
    if (animate) svg.setAttribute('class', 'tm-ofs-svg tm-ofs-anim')

    if (animate) {
      for (const r of reveals) {
        r.el.setAttribute('stroke-dasharray', String(r.length))
        r.el.setAttribute('stroke-dashoffset', String(r.length))
        r.label?.setAttribute('opacity', '0')
        // an arrowhead waits for its line: hidden until the line has drawn in
        const marker = (r.el as unknown as { attributes: Record<string, string> }).attributes?.['marker-end']
        if (marker) { r.el.setAttribute('data-marker', marker); r.el.removeAttribute('marker-end') }
      }
    }

    wrap.appendChild(Dom.el('div', { class: 'tm-ofs-stage' }, svg, tip))
    // one line under the strip: the loop on the left; the table and the full flow on the right
    const hidden = data.edges.filter(WorkFlowModel.wentBack).length - arcs.filter((a) => !a.forward).length
    wrap.appendChild(OverviewFlowStrip.caption(data, OverviewFlowStrip.table(data, backs), FactsView.of(ctx), hidden, skips))

    if (animate) {
      Motion.onVisible(wrap, () => {
        Motion.run(reveals.length, PLAY_MS, (i) => {
          const r = reveals[i]
          r.el.setAttribute('stroke-dashoffset', '0')
          r.label?.setAttribute('opacity', '1')
          const marker = (r.el as unknown as { attributes: Record<string, string> }).attributes?.['data-marker']
          if (marker) {
            const t = setTimeout(() => r.el.setAttribute('marker-end', marker), MARKER_DELAY_MS)
            if (typeof t === 'object' && t !== null && 'unref' in t && typeof t.unref === 'function') t.unref()
          }
        })
      })
    }
    return wrap
  }

  private static place(data: WorkFlowData): PlacedStep[] {
    const n = data.steps.length
    const pitch = Math.min(MAX_PITCH, (VIEW_W - BOX_W) / (n - 1))
    const x0 = (VIEW_W - (BOX_W + (n - 1) * pitch)) / 2
    const ids = data.steps.map((s) => s.id)
    const band = data.loopBand
    const from = band ? ids.indexOf(band.from) : -1
    const to = band ? ids.indexOf(band.to) : -1
    const maxCount = Math.max(1, ...data.steps.map((s) => s.count))
    return data.steps.map((step, i) => ({
      step,
      x: x0 + i * pitch,
      inLoop: from >= 0 && to >= 0 && i >= Math.min(from, to) && i <= Math.max(from, to),
      r: Math.round(NODE_MIN_R + NODE_SPAN_R * Math.sqrt(step.count / maxCount)),
    }))
  }

  /**
   * back edges whose share of all transitions is at least the Flow page's minimum, drawn between steps we show.
   */
  private static keptBacks(data: WorkFlowData, index: Map<string, number>): FlowEdge[] {
    const total = data.edges.reduce((s, e) => s + e.count, 0)
    const min = data.stateSummary.minEdgeShare
    return data.edges.filter((e) => WorkFlowModel.wentBack(e) && index.has(e.from) && index.has(e.to) && total > 0 && e.count / total >= min)
  }

  private static width(count: number, max: number): number {
    return MIN_W + (MAX_W - MIN_W) * Math.min(1, count / max)
  }

  private static drawBand(svg: SVGElement, data: WorkFlowData, placed: PlacedStep[], y: number): void {
    const loop = placed.filter((p) => p.inLoop)
    if (!data.loopBand || loop.length === 0) return
    // a red bracket under the loop's steps, not a shaded box
    const x1 = loop[0].x + BOX_W / 2 - 34
    const x2 = loop[loop.length - 1].x + BOX_W / 2 + 34
    svg.appendChild(Dom.svg('path', {
      d: `M ${x1} ${y - 8} L ${x1} ${y} L ${x2} ${y} L ${x2} ${y - 8}`,
      fill: 'none', class: 'tm-ofs-band', 'data-role': 'loop-band',
    }))
    // the loop's name sits under its bracket, not apart from it
    const name = Dom.svg('text', { x: String((x1 + x2) / 2), y: String(y + 16), 'text-anchor': 'middle', class: 'tm-ofs-meta', 'data-role': 'loop-band-label' })
    name.appendChild(document.createTextNode(data.loopBand.label))
    svg.appendChild(name)
  }

  private static drawForward(svg: SVGElement, e: FlowEdge, placed: PlacedStep[], index: Map<string, number>, max: number): Reveal {
    const a = placed[index.get(e.from) as number]
    const b = placed[index.get(e.to) as number]
    const x1 = a.x + BOX_W / 2 + a.r + 6
    const x2 = b.x + BOX_W / 2 - b.r - 6
    const y = CY
    const d = `M ${x1} ${y} L ${x2} ${y}`
    const el = Dom.svg('path', {
      d, fill: 'none', class: 'tm-ofs-fwd', 'stroke-width': String(OverviewFlowStrip.width(e.count, max)),
      'data-edge-kind': 'forward', 'data-from': e.from, 'data-to': e.to, 'marker-end': `url(#${ARROW_FWD})`,
    })
    svg.appendChild(el)
    if (!Motion.reduced()) OverviewFlowStrip.flowDots(svg, `M ${x1} ${y} L ${x2} ${y}`, Math.max(1, Math.round((e.count / max) * MAX_FLOW)), 'tm-ofs-flow')
    const length = Math.abs(x2 - x1)
    return { el, length }
  }

  /**
   * small arrowheads that keep moving along a path, turned to face the way they travel
   * (forward along an edge, backwards round a loop): more of them where the step happens more
   */
  private static flowDots(svg: SVGElement, path: string, n: number, cls: string, seconds = FLOW_S): void {
    const head = cls === 'tm-ofs-flow' ? 'M -4 -4 L 5 0 L -4 4 Z' : 'M -5 -5 L 6 0 L -5 5 Z'
    for (let i = 0; i < n; i++) {
      const dot = Dom.svg('path', { d: head, class: cls, 'data-flow': 'dot' })
      dot.appendChild(Dom.svg('animateMotion', {
        // a negative start puts each mark part-way along its path from the first frame, never parked at 0,0
        dur: `${seconds}s`, repeatCount: 'indefinite', path, rotate: 'auto', begin: `-${((seconds / n) * i).toFixed(2)}s`,
      }))
      svg.appendChild(dot)
    }
  }

  private static arcs(backs: FlowEdge[], placed: PlacedStep[], index: Map<string, number>, max: number, forward: ReadonlySet<FlowEdge> = new Set()): PlacedArc[] {
    const maxSpan = Math.max(1, placed.length - 1)
    const taken: Array<{ x: number; y: number }> = []
    const sorted = [...backs].sort((a, b) => spanOf(a) - spanOf(b) || b.count - a.count)
    function spanOf(e: FlowEdge): number {
      return Math.abs((index.get(e.from) as number) - (index.get(e.to) as number))
    }
    const smallest = Math.min(...sorted.map((e) => e.count), Infinity)
    const out: PlacedArc[] = []
    for (const edge of sorted) {
      const a = placed[index.get(edge.from) as number]
      const b = placed[index.get(edge.to) as number]
      const fwd = forward.has(edge)
      // a forward curve leaves just left of its step's top, so it rises over a go-back that lands there
      const sx = a.x + BOX_W / 2 - (fwd ? 12 : 0)
      const ex = b.x + BOX_W / 2
      const sy = CY - a.r - 4
      const ey = CY - b.r - 4
      const span = spanOf(edge)
      let level = 0
      let apexY = 0
      const mid = (sx + ex) / 2
      for (; level < 6; level++) {
        apexY = Math.max(TOP_PAD, BOX_Y - (ARC_BASE + (span / maxSpan) * ARC_SPAN * 3 + level * ARC_LEVEL))
        const clash = taken.some((t) => Math.abs(t.x - mid) < LABEL_W && Math.abs(t.y - apexY) < LABEL_H + 4)
        if (!clash) break
      }
      taken.push({ x: mid, y: apexY })
      const h = (BOX_Y - apexY) * (4 / 3)
      const short = edge.count === smallest && sorted.length > 2
      out.push({
        edge,
        d: `M ${sx} ${sy} C ${sx} ${BOX_Y - h}, ${ex} ${BOX_Y - h}, ${ex} ${ey}`,
        apexX: mid,
        apexY,
        labelX: mid,
        labelY: apexY - 6,
        label: fwd ? '' : short ? W.arcLabelShort(edge.count) : W.arcLabel(edge.count),
        forward: fwd,
        width: OverviewFlowStrip.width(edge.count, max),
        length: Math.abs(ex - sx) + 2 * (BOX_Y - apexY),
      })
    }
    OverviewFlowStrip.placeLabels(out)
    return out
  }

  /** puts each label above or below its own arc, at the first spot that no arc and no other label crosses */
  private static placeLabels(arcs: PlacedArc[]): void {
    const lines = arcs.map((a) => OverviewFlowStrip.points(a.d))
    const set: Array<{ x: number; y: number; half: number }> = []
    arcs.forEach((arc, i) => {
      const half = (arc.label.length * CHAR_W) / 2 + 3
      const own = lines[i]!
      const spots = LABEL_SPOTS.flatMap((t) => {
        const x = own[Math.round(t * (own.length - 1))]!.x
        const near = own.filter((p) => Math.abs(p.x - x) <= half).map((p) => p.y)
        return [{ x, y: Math.min(...near) - 7 }, { x, y: Math.max(...near) + 17 }]
      })
      const free = spots.find((s) => s.y - 12 >= 0
        && !lines.some((line) => line.some((p) => Math.abs(p.x - s.x) < half && p.y > s.y - 14 && p.y < s.y + 5))
        && !set.some((o) => Math.abs(o.x - s.x) < Math.max(LABEL_W, half + o.half) && Math.abs(o.y - s.y) < LABEL_H + 4))
      if (free) { arc.labelX = free.x; arc.labelY = free.y }
      set.push({ x: arc.labelX, y: arc.labelY, half })
    })
  }

  /** points along a cubic path written as "M x y C x y, x y, x y" */
  private static points(d: string): Array<{ x: number; y: number }> {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = (d.match(/-?[\d.]+/g) ?? []).map(Number) as [number, number, number, number, number, number, number, number]
    return Array.from({ length: 201 }, (_, i) => {
      const t = i / 200
      const u = 1 - t
      const at = (a: number, b: number, c: number, e: number): number => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e
      return { x: at(x0, x1, x2, x3), y: at(y0, y1, y2, y3) }
    })
  }

  private static drawArc(svg: SVGElement, arc: PlacedArc): Reveal {
    const el = Dom.svg('path', {
      // a skip is a plain forward step: thin and grey with its own arrow, never louder than a red go-back
      d: arc.d, fill: 'none', class: arc.forward ? 'tm-ofs-skip' : 'tm-ofs-arc', 'stroke-width': String(arc.forward ? MIN_W : arc.width),
      'data-edge-kind': arc.forward ? 'skip' : 'back', 'data-from': arc.edge.from, 'data-to': arc.edge.to, 'marker-end': `url(#${arc.forward ? ARROW_SKIP : ARROW_BACK})`,
    })
    svg.appendChild(el)
    if (arc.forward) {
      return { el, length: arc.length }
    }
    const label = Dom.svg('text', {
      x: String(arc.labelX), y: String(arc.labelY), 'text-anchor': 'middle', class: 'tm-ofs-arc-label',
    })
    label.appendChild(document.createTextNode(arc.label))
    svg.appendChild(label)
    // one red dot keeps going round a go-back; a forward curve gets the forward marks
    if (!Motion.reduced()) OverviewFlowStrip.flowDots(svg, arc.d, 1, 'tm-ofs-loopdot', 2.8)
    return { el, length: arc.length, label }
  }

  private static drawBox(p: PlacedStep, tip: HTMLElement, ctx: PageContext, top = 0, follows: string | null = null): SVGElement {
    const s = p.step
    // no time was recorded for any of them: say nothing, never 0
    const avg = s.totalMs > 0 ? Format.duration(s.avgMs) : null
    // the same base as Work: the agent's step time (WorkFlowModel), null for your own time
    const sharePct = s.sharePct
    const href = ReportRouter.link('work', 'step', s.id)
    const g = Dom.svg('g', {
      class: WorkFlowModel.isProblem(s) ? 'tm-ofs-node loop' : 'tm-ofs-node',
      'data-step-id': s.id,
      role: 'button',
      tabindex: '0',
      'aria-label': W.stepAria(s.label, s.count, avg, sharePct, s.failed),
    })
    const cx = p.x + BOX_W / 2
    // a generous invisible hit area, then the filled node: size is how often, red is the loop
    g.appendChild(Dom.svg('rect', { x: String(p.x + 10), y: String(CY - 30), width: String(BOX_W - 20), height: '96', class: 'tm-ofs-hit' }))
    g.appendChild(Dom.svg('circle', { cx: String(cx), cy: String(CY), r: String(p.r), class: WorkFlowModel.isProblem(s) ? 'tm-ofs-box loop' : 'tm-ofs-box' }))
    const label = Dom.svg('text', { x: String(cx), y: String(CY + 46), 'text-anchor': 'middle', class: 'tm-ofs-label' })
    label.appendChild(document.createTextNode(s.label))
    const meta = Dom.svg('text', { x: String(cx), y: String(CY + 64), 'text-anchor': 'middle', class: 'tm-ofs-meta' })
    meta.appendChild(document.createTextNode(W.stepMeta(s.count, avg)))
    if (follows !== null) {
      const f = Dom.svg('text', { x: String(cx), y: String(CY + 80), 'text-anchor': 'middle', class: 'tm-ofs-follows', 'data-role': 'follows' })
      f.appendChild(document.createTextNode(W.follows(follows)))
      g.appendChild(f)
    }
    // a red dot says why it is red, so it never looks wrong when its go-back arc is one of those left out
    if (WorkFlowModel.isProblem(s)) {
      const why = Dom.svg('text', { x: String(cx), y: String(CY + (follows !== null ? 96 : 80)), 'text-anchor': 'middle', class: 'tm-ofs-follows', 'data-role': 'why-red' })
      why.appendChild(document.createTextNode(W.whyRed(s.failed, s.loops, s.sharePct)))
      g.appendChild(why)
    }
    g.appendChild(label)
    g.appendChild(meta)

    const show = (): void => {
      tip.textContent = `${s.label}: ${W.tipBody(s.count, sharePct, s.failed, s.totalMs > 0)}`
      tip.setAttribute('style', `left: ${((p.x + BOX_W / 2) / VIEW_W) * 100}%; top: ${((CY + 72 - top) / (VIEW_H - top)) * 100}%;`)
      tip.removeAttribute('hidden')
    }
    const hide = (): void => { tip.setAttribute('hidden', '') }
    g.addEventListener('mouseenter', show)
    g.addEventListener('mouseleave', hide)
    g.addEventListener('focus', show)
    g.addEventListener('blur', hide)
    g.addEventListener('click', () => ctx.navigate(href))
    g.addEventListener('keydown', (e: Event) => {
      const key = (e as KeyboardEvent | undefined)?.key
      if (key === 'Enter' || key === ' ') ctx.navigate(href)
      else if (key === 'Escape') hide()
    })
    return g
  }

  private static caption(data: WorkFlowData, table: HTMLElement, facts: ReadonlyMap<FactId, Fact>, hidden = 0, skips: FlowEdge[] = []): HTMLElement {
    const open = Dom.el('a', { class: 'tm-btn-link tm-ofs-open', href: ReportRouter.link('work', 'flow') }, W.openFlow)
    const link = hidden > 0 ? Dom.el('span', { class: 'tm-ofs-hidden' }, `${W.hiddenBacks(hidden)} `, open) : open
    const band = data.loopBand
    const left = band
      ? Dom.el('span', { class: 'tm-ofs-loopnote' },
        Dom.el('span', { class: 'tm-dot bad', 'aria-hidden': 'true' }),
        Dom.el('strong', { class: 'tm-ofs-loopname' }, band.label),
        FactText.el('span', { class: 'tm-ofs-loopshare' }, FactWords.loopShare(), facts))
      : Dom.el('span', {})
    const skipNote = skips.length > 0 ? [Dom.el('span', { class: 'tm-ofs-skipnote' }, W.skipNote(skips.map((e) => `${e.from} to ${e.to}`)))] : []
    return Dom.el('div', { class: 'tm-ofs-caption' }, left, ...skipNote, table, link)
  }

  private static table(data: WorkFlowData, backs: FlowEdge[]): HTMLElement {
    const cell = (tag: string, text: string): HTMLElement => Dom.el(tag, {}, text)
    const head = (cols: readonly string[]): HTMLElement => Dom.el('tr', {}, ...cols.map((c) => cell('th', c)))
    const stepRows = data.steps.map((s) => Dom.el('tr', {},
      cell('td', s.label), cell('td', String(s.count)), cell('td', s.totalMs > 0 ? Format.duration(s.avgMs) : W.noTime),
      cell('td', s.totalMs <= 0 ? W.noTime : s.sharePct === null ? W.yourTime : `${s.sharePct}%`), cell('td', String(s.failed))))
    const backRows = backs.map((e) => Dom.el('tr', {}, cell('td', e.from), cell('td', e.to), cell('td', String(e.count))))
    const kids: HTMLElement[] = [
      Dom.el('summary', {}, W.tableSummary),
      Dom.el('table', { class: 'tm-ofs-table' }, Dom.el('thead', {}, head(W.tableStepHead)), Dom.el('tbody', {}, ...stepRows)),
    ]
    if (backRows.length > 0) {
      kids.push(Dom.el('table', { class: 'tm-ofs-table' },
        Dom.el('caption', {}, W.tableBackTitle), Dom.el('thead', {}, head(W.tableBackHead)), Dom.el('tbody', {}, ...backRows)))
    }
    return Dom.el('details', { class: 'tm-ofs-details' }, ...kids)
  }
}
