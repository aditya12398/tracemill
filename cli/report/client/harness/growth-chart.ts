import { Dom } from '../../../viewer/client/dom'
import { ReportRouter } from '../report-router'
import { Motion } from '../ui/motion'
import { HARNESS_GROWTH_WORDS as W } from '../words/harness-growth-words'
import { HARNESS_WORDS } from '../words/harness-words'
import type { HarnessFix, HarnessRange, HarnessRound } from './harness-data'
import type { HarnessView } from './harness-source'

export interface GrowthChartOptions {
  /** query kept on pin links, for example { sample: '1' } */
  query?: Record<string, string>
  /** false on the stage view, where a pin must not leave the screen */
  links?: boolean
  /** the narrower drawing that sits beside the picked fix, with its labels at their real size */
  compact?: boolean
  /** where a pin leads; its mistake when left out */
  pinLink?: (fixId: string) => string
  /** the fix shown beside the chart, marked on its pin */
  picked?: string
  onPick?: (fixId: string) => void
  /** the pin to give the focus back to */
  focus?: string
  animate?: boolean
}

/** Where things sit in one drawing of the chart, in viewBox units. */
export interface ChartLayout {
  width: number
  height: number
  left: number
  right: number
  top: number
  bottom: number
  /** baselines of the pin label rows above the plot */
  labelY: number[]
  /** estimated width of one label character, used to keep labels from overlapping */
  charW: number
  /** from a removed fix's title to its second line */
  subDy: number
}

interface Pin {
  fix: HarnessFix
  round: number
  removed: boolean
  x: number
  y: number
}

/** The growth chart: finished share per learning round with its spread, the baseline, and one pin per fix. Inline SVG, viewBox 1376 × 470. */
export class GrowthChart {
  static readonly WIDTH = 1376
  static readonly HEIGHT = 470
  static readonly LEFT = 56
  static readonly RIGHT = 1126
  /** baselines of the pin label rows above the plot */
  static readonly LABEL_Y = [14, 40, 66, 92, 118]
  /** estimated width of one label character at 12px / 600, used to keep labels from overlapping */
  static readonly CHAR_W = 7
  static readonly LABEL_CHARS = 44
  static readonly WIDE: ChartLayout = {
    width: GrowthChart.WIDTH, height: GrowthChart.HEIGHT, left: GrowthChart.LEFT, right: GrowthChart.RIGHT,
    top: 150, bottom: 416, labelY: GrowthChart.LABEL_Y, charW: GrowthChart.CHAR_W, subDy: 15,
  }
  static readonly COMPACT: ChartLayout = {
    width: 908, height: 456, left: 44, right: 724, top: 136, bottom: 430, labelY: [14, 34, 54, 74, 94, 114], charW: 6.3, subDy: 20,
  }

  /** whole percent of a 0..1 share */
  static pct(share: number): number {
    return Math.round(share * 100)
  }

  /** 41000 -> "41k", 1200000 -> "1.2M", 800 -> "800" */
  static compact(n: number): string {
    if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`
    if (n >= 1000) return `${Math.round(n / 1000)}k`
    return String(Math.round(n))
  }

  static maxRound(rounds: HarnessRound[]): number {
    return Math.max(1, ...rounds.map((r) => r.round))
  }

  /** x position of a round, shared with the strips under the chart so both use one axis */
  static x(round: number, max: number, layout: ChartLayout = GrowthChart.WIDE): number {
    return layout.left + ((layout.right - layout.left) * Math.min(round, max)) / max
  }

  static tip(r: HarnessRound): string {
    const f = r.finished
    if (f === null) return `Round ${r.round}: ${HARNESS_WORDS.notMeasured}`
    return `Round ${r.round}: ${GrowthChart.pct(f.mean)}% (${GrowthChart.pct(f.lo)}–${GrowthChart.pct(f.hi)}%), ${f.tasks} tasks × ${f.runs} runs`
  }

  static render(view: HarnessView, opts: GrowthChartOptions = {}): HTMLElement {
    const d = view.data
    const rounds = [...d.rounds].sort((a, b) => a.round - b.round)
    const max = GrowthChart.maxRound(rounds)
    const pts = rounds.filter((r) => r.finished !== null).map((r) => ({ round: r.round, f: r.finished as HarnessRange }))
    const L = opts.compact ? GrowthChart.COMPACT : GrowthChart.WIDE
    const T = L.top
    const B = L.bottom
    const yOf = (share: number): number => B - (B - T) * Math.min(1, Math.max(0, share))
    const xOf = (round: number): number => GrowthChart.x(round, max, L)
    const svg = Dom.svg('svg', {
      class: 'tm-hgchart-svg',
      viewBox: `0 0 ${L.width} ${L.height}`,
      role: 'img',
      'aria-label': GrowthChart.summary(pts),
    })

    // grid and axes
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      svg.appendChild(Dom.svg('line', { class: 'tm-hgchart-grid', x1: String(L.left), x2: String(L.right), y1: String(yOf(v)), y2: String(yOf(v)) }))
      svg.appendChild(GrowthChart.text({ class: 'tm-hgchart-tick mono', x: String(L.left - (opts.compact ? 8 : 10)), y: String(yOf(v) + 4), 'text-anchor': 'end' }, `${Math.round(v * 100)}%`))
    }
    for (let r = 0; r <= max; r++) {
      svg.appendChild(GrowthChart.text({ class: 'tm-hgchart-tick mono', x: String(xOf(r)), y: String(B + 24), 'text-anchor': 'middle' }, String(r)))
    }
    svg.appendChild(GrowthChart.text({ class: 'tm-hgchart-tick', x: String(L.right + (opts.compact ? 14 : 10)), y: String(B + 24) }, W.roundWord))

    // the spread across runs, as a soft band; a round without results breaks it
    const segments = GrowthChart.segments(rounds)
    for (const seg of segments) {
      if (seg.length < 2) continue
      const top = seg.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.round)} ${yOf(p.f.hi)}`)
      const bottom = [...seg].reverse().map((p) => `L${xOf(p.round)} ${yOf(p.f.lo)}`)
      svg.appendChild(Dom.svg('path', { class: 'tm-hgchart-band', d: `${top.join(' ')} ${bottom.join(' ')} Z`, fill: 'var(--accent)', 'fill-opacity': '0.2', stroke: 'none' }))
    }

    // baseline and the hand-built reference, dashed, labelled at the right end
    const bare = opts.compact ? W.noFixesLine : W.bareAgent
    if (d.baseline) GrowthChart.reference(svg, L, yOf(d.baseline.finished.mean), `${bare} ${GrowthChart.pct(d.baseline.finished.mean)}%`, 'var(--muted)', '400')
    // beside the end value, so the compact chart writes it under its line
    if (d.byHand) GrowthChart.reference(svg, L, yOf(d.byHand.finished.mean), `${d.byHand.label} ${GrowthChart.pct(d.byHand.finished.mean)}%`, 'var(--warn)', '600', opts.compact ? 18 : 4)

    // the line itself
    const lineD = segments.map((seg) => seg.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.round)} ${yOf(p.f.mean)}`).join(' ')).join(' ')
    const line = Dom.svg('path', { class: 'tm-hgchart-line', d: lineD, fill: 'none', stroke: 'var(--accent)', 'stroke-width': '3', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: '1', 'stroke-dasharray': '1', 'stroke-dashoffset': '0' })
    svg.appendChild(line)
    const last = pts[pts.length - 1]
    let endDot: SVGElement | null = null
    let endLabel: SVGElement | null = null
    if (last) {
      const ex = xOf(last.round)
      const ey = yOf(last.f.mean)
      endDot = Dom.svg('circle', { class: 'tm-hgchart-end', cx: String(ex), cy: String(ey), r: '8', fill: 'var(--accent)' })
      const at = opts.compact ? { x: String(ex + 12), y: String(ey - 6), 'text-anchor': 'start' } : { x: String(ex - 18), y: String(ey - 14), 'text-anchor': 'end' }
      endLabel = GrowthChart.text({ class: 'tm-hgchart-value mono', ...at, fill: 'var(--accent)' }, `${GrowthChart.pct(last.f.mean)}%`)
      svg.appendChild(endDot)
      svg.appendChild(endLabel)
    }

    // hover or focus a round
    const tip = Dom.el('div', { class: 'tm-hgchart-tip', role: 'tooltip', hidden: '' })
    const step = (L.right - L.left) / max
    for (const p of pts) {
      const r = rounds.find((x) => x.round === p.round) as HarnessRound
      const text = GrowthChart.tip(r)
      const hit = Dom.svg('rect', { class: 'tm-hgchart-hit', x: String(xOf(p.round) - step / 2), y: String(T - 10), width: String(step), height: String(B - T + 20), fill: 'transparent', tabindex: '0', 'aria-label': text })
      const show = (): void => {
        tip.textContent = text
        tip.setAttribute('style', `left:${(xOf(p.round) / L.width) * 100}%;top:${(yOf(p.f.mean) / L.height) * 100}%`)
        tip.removeAttribute('hidden')
      }
      const hide = (): void => { tip.setAttribute('hidden', '') }
      hit.addEventListener('mouseenter', show)
      hit.addEventListener('focus', show)
      hit.addEventListener('mouseleave', hide)
      hit.addEventListener('blur', hide)
      svg.appendChild(hit)
    }

    // one pin per fix, on the line at the round it was added (or removed)
    const pins = GrowthChart.pins(d.fixes, pts, max, xOf, yOf, d.baseline?.finished.mean ?? null, B)
    const pinEls: Array<{ el: SVGElement; x: number }> = []
    const places = GrowthChart.placements(pins, L)
    pins.forEach((pin, i) => {
      const level = L.labelY[places[i].row]
      const tx = places[i].left ? pin.x - 6 : pin.x + 6
      const anchor = places[i].left ? 'end' : 'start'
      const title = GrowthChart.fitTitle(pin.fix.title, pin.x, L, places[i].left)
      const sub = pin.removed ? `${W.removedIn} ${pin.fix.removedRound ?? pin.round}` : null
      const full = `${pin.fix.title}, ${pin.removed ? `${W.removedIn} ${pin.fix.removedRound ?? pin.round}` : `${W.addedIn} ${pin.fix.addedRound}`}`
      const kids: SVGElement[] = [
        Dom.svg('line', { class: 'tm-hgchart-stem', x1: String(pin.x), x2: String(pin.x), y1: String(level + (sub ? L.subDy + 4 : 6)), y2: String(pin.y - 6), stroke: 'var(--node-outline)', 'stroke-width': '1' }),
        pin.removed
          ? Dom.svg('circle', { class: 'tm-hgchart-pin hollow', cx: String(pin.x), cy: String(pin.y), r: '7', fill: 'none', stroke: 'var(--bad)', 'stroke-width': '2.5' })
          : Dom.svg('circle', { class: 'tm-hgchart-pin', cx: String(pin.x), cy: String(pin.y), r: '6', fill: 'var(--accent)' }),
        GrowthChart.text({ class: 'tm-hgchart-pin-label', x: String(tx), y: String(level), 'text-anchor': anchor, fill: pin.removed ? 'var(--bad)' : pin.fix.id === opts.picked ? 'var(--accent)' : 'var(--ink)' }, title),
      ]
      if (sub) kids.push(GrowthChart.text({ class: 'tm-hgchart-pin-sub', x: String(tx), y: String(level + L.subDy), 'text-anchor': anchor, fill: 'var(--bad)' }, sub))
      const attrs: Record<string, string> = { class: pin.removed ? 'tm-hgchart-pinwrap removed' : 'tm-hgchart-pinwrap', 'aria-label': full, 'data-fix': pin.fix.id }
      if (pin.fix.id === opts.picked) attrs['aria-current'] = 'true'
      let wrap: SVGElement
      if (opts.links === false) {
        wrap = Dom.svg('g', attrs, ...kids)
      } else {
        wrap = Dom.svg('a', { ...attrs, href: opts.pinLink?.(pin.fix.id) ?? ReportRouter.link('problems', 'mistakes', pin.fix.id, opts.query), tabindex: '0' }, ...kids)
        wrap.addEventListener('click', () => opts.onPick?.(pin.fix.id))
      }
      svg.appendChild(wrap)
      pinEls.push({ el: wrap, x: pin.x })
    })

    const wrap = Dom.el('div', { class: opts.compact ? 'tm-hgchart compact' : 'tm-hgchart' }, svg, tip)
    if (opts.animate !== false) GrowthChart.animate(wrap, line, endDot, endLabel, pinEls, L.left, last ? xOf(last.round) : L.right)
    const focused = pinEls.find((_, i) => pins[i]!.fix.id === opts.focus)?.el
    if (focused) queueMicrotask(() => (focused as { focus?: () => void }).focus?.())
    return wrap
  }

  /** the same numbers as the chart, for the table view */
  static summary(pts: Array<{ round: number; f: HarnessRange }>): string {
    if (pts.length === 0) return `${W.chartLabel}: not measured yet.`
    const a = pts[0]
    const z = pts[pts.length - 1]
    return `${W.chartLabel}: ${GrowthChart.pct(a.f.mean)}% at round ${a.round}, ${GrowthChart.pct(z.f.mean)}% at round ${z.round}.`
  }

  /** runs of rounds that have results; a round without them ends the run */
  static segments(rounds: HarnessRound[]): Array<Array<{ round: number; f: HarnessRange }>> {
    const out: Array<Array<{ round: number; f: HarnessRange }>> = []
    let cur: Array<{ round: number; f: HarnessRange }> = []
    for (const r of rounds) {
      if (r.finished === null) {
        if (cur.length) out.push(cur)
        cur = []
      } else cur.push({ round: r.round, f: r.finished })
    }
    if (cur.length) out.push(cur)
    return out
  }

  private static pins(fixes: HarnessFix[], pts: Array<{ round: number; f: HarnessRange }>, max: number, xOf: (r: number) => number, yOf: (s: number) => number, base: number | null, bottom: number): Pin[] {
    const out: Pin[] = []
    for (const fix of fixes) {
      if (fix.addedRound === null) continue
      const removed = fix.status === 'removed' || fix.status === 'rejected'
      const round = Math.min(max, removed && fix.removedRound !== null ? fix.removedRound : fix.addedRound)
      const at = [...pts].reverse().find((p) => p.round <= round)
      const share = at ? at.f.mean : base
      out.push({ fix, round, removed, x: xOf(round), y: share === null ? bottom : yOf(share) })
    }
    return out.sort((a, b) => a.x - b.x)
  }

  /**
   * the row for each pin label (pins are sorted by x): the first row where it does not run into the label before it.
   * A removed fix has a second line ("removed in round N") that reaches into the row below, so it takes that row too.
   */
  static levels(pins: Array<{ x: number; fix: { title: string }; removed?: boolean }>): number[] {
    return GrowthChart.placements(pins).map((pl) => pl.row)
  }

  /**
   * every label gets its own room: no label runs into another on its row, no stem from a higher
   * label strikes through it, and its own stem strikes through no label below it. A label sits right
   * of its stem, or left of it when the right has no room on any row.
   */
  static placements(pins: Array<{ x: number; fix: { title: string }; removed?: boolean }>, layout: ChartLayout = GrowthChart.WIDE): Array<{ row: number; left: boolean }> {
    const rows = layout.labelY.length
    const GAP = 8
    const items = pins.map((p) => ({ p, width: GrowthChart.labelWidth(p.fix.title, p.x, layout) }))
    type Place = { row: number; left: boolean; last: number; a: number; z: number }
    const place = (i: number, row: number, left: boolean): Place | null => {
      const { p } = items[i]
      // a label left of its stem has that side's room
      const width = left ? GrowthChart.labelWidth(p.fix.title, p.x, layout, true) : items[i].width
      const last = p.removed ? row + 1 : row
      if (last >= rows) return null
      // the text starts 6 units off its own stem, so a stem at the label's edge (a shared x) does not strike it
      const [a, z] = left ? [p.x - width, p.x - 2] : [p.x + 2, p.x + width]
      if (a < layout.left - 40 || z > layout.width) return null
      return { row, left, last, a, z }
    }
    // two labels clash when they share a row and overlap, or when either one's stem runs down through the other
    const clash = (i: number, m: Place, j: number, n: Place): boolean => {
      const shareRow = m.row <= n.last && n.row <= m.last
      if (shareRow && m.a < n.z + GAP && n.a < m.z + GAP) return true
      const xi = items[i].p.x
      const xj = items[j].p.x
      if (n.row > m.last && xi > n.a && xi < n.z) return true
      if (m.row > n.last && xj > m.a && xj < m.z) return true
      return false
    }
    const options = (i: number): Place[] => {
      const out: Place[] = []
      for (const left of [false, true]) for (let r = 0; r < rows; r++) { const pl = place(i, r, left); if (pl) out.push(pl) }
      // in the narrow drawing, a title is cut only when neither side of its stem holds it whole
      const cut = (pl: Place): number => GrowthChart.fitTitle(items[i].p.fix.title, items[i].p.x, layout, pl.left) === items[i].p.fix.title ? 0 : 1
      const whole = out.filter((pl) => cut(pl) === 0)
      return layout === GrowthChart.WIDE || whole.length === 0 ? out : whole
    }
    const chosen: Place[] = []
    let budget = 20000
    const search = (i: number): boolean => {
      if (i === items.length) return true
      for (const pl of options(i)) {
        if (--budget < 0) return false
        if (chosen.every((c, j) => !clash(i, pl, j, c))) {
          chosen.push(pl)
          if (search(i + 1)) return true
          chosen.pop()
        }
      }
      return false
    }
    if (search(0)) return chosen.map((c) => ({ row: c.row, left: c.left }))
    // too many pins for clean room: rows in turn, right of the stem (the chart stays readable, not perfect)
    return items.map((it, i) => ({ row: it.p.removed ? (i % (rows - 1)) : i % rows, left: false }))
  }

  /** the label's drawn width: the whole title when it fits before the edge, cut at a word otherwise */
  static labelWidth(title: string, x: number, layout: ChartLayout = GrowthChart.WIDE, left = false): number {
    return GrowthChart.fitTitle(title, x, layout, left).length * layout.charW + 16
  }

  static fitTitle(title: string, x: number, layout: ChartLayout = GrowthChart.WIDE, left = false): string {
    // the wide chart has always cut by the room to the right, whichever side the label takes
    const side = left && layout !== GrowthChart.WIDE ? x : layout.width - x
    const room = Math.max(8, Math.floor((side - (layout === GrowthChart.WIDE ? 22 : 8)) / layout.charW))
    const n = Math.min(room, GrowthChart.LABEL_CHARS)
    if (title.length <= n) return title
    const cut = title.slice(0, n - 1)
    const sp = cut.lastIndexOf(' ')
    return `${(sp > n / 2 ? cut.slice(0, sp) : cut).replace(/[\s,:;]+$/, '')}…`
  }

  private static reference(svg: SVGElement, layout: ChartLayout, y: number, label: string, color: string, weight: string, dy = 4): void {
    svg.appendChild(Dom.svg('line', { class: 'tm-hgchart-ref', x1: String(layout.left), x2: String(layout.right), y1: String(y), y2: String(y), stroke: color, 'stroke-width': '1.5', 'stroke-dasharray': '6 5' }))
    svg.appendChild(GrowthChart.text({ class: 'tm-hgchart-reflabel', x: String(layout.right + (layout === GrowthChart.WIDE ? 20 : 12)), y: String(y + dy), fill: color === 'var(--muted)' ? 'var(--muted)' : 'var(--ink)', 'font-weight': weight }, label))
  }

  private static clip(s: string, n: number): string {
    return s.length > n ? `${s.slice(0, n - 1)}…` : s
  }

  private static text(attrs: Record<string, string>, s: string): SVGElement {
    return Dom.svg('text', attrs, document.createTextNode(s))
  }

  /** draws the line left to right and drops the pins as it passes; the final state is in the DOM from the start */
  private static animate(host: HTMLElement, line: SVGElement, endDot: SVGElement | null, endLabel: SVGElement | null, pins: Array<{ el: SVGElement; x: number }>, startX: number, endX: number): void {
    Motion.onVisible(host, () => {
      if (Motion.reduced()) return
      const span = Math.max(1, endX - startX)
      line.setAttribute('stroke-dashoffset', '1')
      endDot?.setAttribute('opacity', '0')
      endLabel?.setAttribute('opacity', '0')
      for (const p of pins) p.el.setAttribute('opacity', '0')
      const steps = 56
      Motion.run(steps, 1400, (i) => {
        const prog = (i + 1) / steps
        line.setAttribute('stroke-dashoffset', String(1 - prog))
        const reached = startX + span * prog
        for (const p of pins) if (p.x <= reached + 0.5) p.el.setAttribute('opacity', '1')
        if (prog >= 1) {
          endDot?.setAttribute('opacity', '1')
          endLabel?.setAttribute('opacity', '1')
          for (const p of pins) p.el.setAttribute('opacity', '1')
        }
      })
    })
  }
}
