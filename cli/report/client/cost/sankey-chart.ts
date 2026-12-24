import { Dom } from '../../../viewer/client/dom'
import { COST_WORDS as W } from '../words/cost-words'
import { CostFormat as F } from './cost-format'
import type { CostPick } from './cost-pick'
import { SankeyLayout, type LaidBand, type LaidNode } from './sankey-layout'

export interface SankeyHandlers {
  pick(col: number, id: string): void
  showAll(): void
  /** "See these tasks" for a node, or null where it has none */
  seeLink(col: number, id: string): string | null
  /** each node's button as it is drawn, so the page can give the focus back after a redraw */
  button(key: string, element: HTMLElement): void
}

/** a node shorter than this (in layout units, ~px on the board) puts its label on one line */
const COMPACT_UNDER = 64
/** the plot's shortest height in px, as cost-style sets it: labels take the most room there */
const PLOT_MIN = 360
/** the label heights in px the de-overlap pass keeps apart */
const LABEL_H = { big: 76, compact: 22, link: 28, gap: 6 }
/** a one-line label wider than its column wraps to two lines: rough width of a character, and of the share and gaps */
const CHAR_W = 7.4
const SHARE_W = 64
/** label column widths in px, as cost-style sets them */
const LABEL_COL = { tokens: 240, time: 290, right: 248 }
const NODES_WITH_LINK = new Set(['1:loop', '2:not'])

/** The Cost Sankey: three columns of nodes, ribbons between them, and a text table of every flow. Nodes are buttons that pick. */
export class SankeyChart {
  static render(pick: CostPick, on: SankeyHandlers): HTMLElement {
    const { set } = pick
    const { nodes, bands } = SankeyLayout.of(set)
    const H = SankeyLayout.HEIGHT
    const pct = (u: number): string => `${((u / H) * 100).toFixed(3)}%`

    const root = Dom.el('section', { class: `tm-sk tm-sk-${set.view}${pick.any ? ' picked' : ''}`, 'aria-label': W.table.caption(set.view) })
    root.appendChild(SankeyChart.head(pick, on))

    const cells = {
      lab0: Dom.el('div', { class: 'tm-sk-lab tm-sk-lab0' }),
      bar0: Dom.el('div', { class: 'tm-sk-bars', 'aria-hidden': 'true' }),
      rib0: SankeyChart.ribbonSvg(),
      ribCell: Dom.el('div', { class: 'tm-sk-ribcell' }),
      bar1: Dom.el('div', { class: 'tm-sk-bars', 'aria-hidden': 'true' }),
      mid: Dom.el('div', { class: 'tm-sk-mid' }),
      rib1: SankeyChart.ribbonSvg(),
      lab1: Dom.el('div', { class: 'tm-sk-lab tm-sk-lab1' }),
      bar2: Dom.el('div', { class: 'tm-sk-bars', 'aria-hidden': 'true' }),
      lab2: Dom.el('div', { class: 'tm-sk-lab tm-sk-lab2' }),
    }
    cells.ribCell.appendChild(cells.rib0)
    cells.mid.appendChild(cells.rib1)
    cells.mid.appendChild(cells.lab1)
    const plot = Dom.el('div', { class: 'tm-sk-plot' }, cells.lab0, cells.bar0, cells.ribCell, cells.bar1, cells.mid, cells.bar2, cells.lab2)
    root.appendChild(plot)

    // ribbons: calm ones first, so the gold and red sit on top
    const calm = (b: LaidBand): boolean => b.to === 'ok' || (b.from === 'ok' && b.to === 'fin')
    for (const b of [...bands.filter(calm), ...bands.filter((x) => !calm(x))]) {
      const svg = b.col === 0 ? cells.rib0 : cells.rib1
      const { all, on: kept } = pick.band(b.col, b.from, b.to)
      const tone = SankeyChart.bandTone(pick, b)
      const title = SankeyChart.bandHover(pick, b)
      if (!pick.any) {
        svg.appendChild(SankeyChart.ribbon(b, 1, `tm-sk-band ${tone}`, title))
        continue
      }
      svg.appendChild(SankeyChart.ribbon(b, 1, 'tm-sk-band faded', title))
      if (kept > 0) svg.appendChild(SankeyChart.ribbon(b, kept / all, `tm-sk-band ${tone} kept`, title))
    }

    // bars
    const barCell = [cells.bar0, cells.bar1, cells.bar2]
    for (const n of nodes) {
      const kept = pick.node(n.col, n.id).value
      const style = `top: ${pct(n.y)}; height: ${pct(n.h)}`
      const title = SankeyChart.nodeHover(pick, n)
      if (!pick.any) {
        barCell[n.col]!.appendChild(Dom.el('div', { class: `tm-sk-bar tone-${n.tone}`, style, title }))
        continue
      }
      barCell[n.col]!.appendChild(Dom.el('div', { class: `tm-sk-bar tone-${n.tone} faded`, style, title }))
      if (kept > 0) {
        const kh = (n.h * kept) / n.value
        barCell[n.col]!.appendChild(Dom.el('div', { class: `tm-sk-bar tone-${n.tone} kept`, style: `top: ${pct(n.y + n.h - kh)}; height: ${pct(kh)}`, title }))
      }
    }

    // labels, pushed apart where they would overlap
    const labCell = [cells.lab0, cells.lab1, cells.lab2]
    for (const col of [0, 1, 2]) {
      const list = nodes.filter((n) => n.col === col)
      const tops = SankeyChart.labelTops(list, pick, on)
      list.forEach((n, i) => labCell[col]!.appendChild(SankeyChart.label(pick, n, tops[i]!, pct, on)))
    }

    root.appendChild(SankeyChart.table(pick, bands, nodes))
    return root
  }

  private static head(pick: CostPick, on: SankeyHandlers): HTMLElement {
    const { set } = pick
    const [c0, c1, c2] = W.columns(set.view)
    const hint = Dom.el('span', { class: 'tm-sk-hint' })
    if (pick.any) {
      const names = pick.picks.flatMap((p, col) => (p === null ? [] : [set.columns[col]!.find((n) => n.id === p)?.label ?? p]))
      hint.appendChild(Dom.el('span', {}, W.showingOnly(names)))
      const all = Dom.el('button', { type: 'button', class: 'tm-sk-showall', 'data-control': 'cost-show-all' }, W.showAll)
      all.addEventListener('click', () => on.showAll())
      hint.appendChild(all)
    } else {
      hint.appendChild(Dom.el('span', {}, W.clickHint(set.view)))
    }
    return Dom.el('div', { class: 'tm-sk-head' },
      Dom.el('h3', { class: 'tm-sk-title c0' }, c0),
      hint,
      Dom.el('h3', { class: 'tm-sk-title c1' }, c1),
      Dom.el('h3', { class: 'tm-sk-title c2' }, c2))
  }

  private static labelTops(list: LaidNode[], pick: CostPick, on: SankeyHandlers): number[] {
    const width = (n: LaidNode): number => (n.col === 0 ? LABEL_COL[pick.set.view] : LABEL_COL.right)
    const oneLine = (n: LaidNode): boolean => SHARE_W + CHAR_W * (n.label.length + SankeyChart.meta(pick, n).length) <= width(n)
    const units = SankeyLayout.HEIGHT / PLOT_MIN
    const gap = LABEL_H.gap * units
    const heights = list.map((n) => units * ((n.h >= COMPACT_UNDER ? LABEL_H.big : oneLine(n) ? LABEL_H.compact : LABEL_H.compact * 2)
      + (SankeyChart.showsLink(pick, n, on) ? LABEL_H.link : 0)))
    const tops = list.map((n, i) => n.y + n.h / 2 - heights[i]! / 2)
    for (let i = 0; i < tops.length; i++) {
      tops[i] = Math.max(tops[i]!, i === 0 ? 0 : tops[i - 1]! + heights[i - 1]! + gap)
    }
    // pushed past the bottom: move back up, keeping the order
    let floor = SankeyLayout.HEIGHT
    for (let i = tops.length - 1; i >= 0; i--) {
      tops[i] = Math.min(tops[i]!, floor - heights[i]!)
      floor = tops[i]! - gap
    }
    return tops
  }

  private static meta(pick: CostPick, n: LaidNode): string {
    const kept = pick.node(n.col, n.id)
    if (kept.tasks === 0) return W.noneHere(pick.set.view)
    return W.nodeMeta(kept.tasks, kept.value > 0 ? F.amount(pick.set.view, kept.value) : W.noneHere(pick.set.view))
  }

  private static showsLink(pick: CostPick, n: LaidNode, on: SankeyHandlers): boolean {
    return NODES_WITH_LINK.has(`${n.col}:${n.id}`) && pick.node(n.col, n.id).tasks > 0 && on.seeLink(n.col, n.id) !== null
  }

  private static label(pick: CostPick, n: LaidNode, top: number, pct: (u: number) => string, on: SankeyHandlers): HTMLElement {
    const { set } = pick
    const kept = pick.node(n.col, n.id)
    const picked = pick.picks[n.col] === n.id
    const compact = n.h < COMPACT_UNDER
    const amount = SankeyChart.meta(pick, n)
    const btn = Dom.el('button', {
      type: 'button',
      class: `tm-sk-node${compact ? ' compact' : ''}${picked ? ' picked' : ''}${kept.value > 0 ? '' : ' empty'}`,
      'data-node': `${n.col}:${n.id}`,
      'aria-pressed': String(picked),
      title: SankeyChart.nodeHover(pick, n),
    },
    Dom.el('span', { class: 'tm-sk-share' }, F.share(kept.value, pick.total, W.none)),
    Dom.el('span', { class: 'tm-sk-name' }, n.label),
    Dom.el('span', { class: 'tm-sk-meta' }, amount))
    btn.addEventListener('click', () => on.pick(n.col, n.id))
    on.button(`${n.col}:${n.id}`, btn)
    const wrap = Dom.el('div', { class: 'tm-sk-label', style: `top: ${pct(top)}` }, btn)
    if (SankeyChart.showsLink(pick, n, on)) {
      wrap.appendChild(Dom.el('a', { class: 'tm-sk-see', href: on.seeLink(n.col, n.id)! }, W.seeTasks))
    }
    return wrap
  }

  /** healthy flows pale, through a failing step gold, into not finished red */
  private static bandTone(pick: CostPick, b: LaidBand): string {
    if (b.col === 1) return b.to === 'not' ? 'bad' : b.from === 'loop' ? 'warn-soft' : 'healthy'
    if (b.to === 'loop') return 'warn'
    const { on } = pick.band(b.col, b.from, b.to)
    return pick.any && on > 0 && pick.bandUnfinished(b.col, b.from, b.to) === on ? 'bad' : 'pale'
  }

  private static ribbonSvg(): SVGElement {
    return Dom.svg('svg', { class: 'tm-sk-rib', viewBox: `0 0 100 ${SankeyLayout.HEIGHT}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' })
  }

  /** a band drawn whole (p = 1) or its kept part (p < 1), kept at the bottom of the band */
  private static ribbon(b: LaidBand, p: number, cls: string, title: string): SVGElement {
    const ha = b.ha * p
    const hb = b.hb * p
    const ya = b.ya + b.ha - ha
    const yb = b.yb + b.hb - hb
    const f = (v: number): string => v.toFixed(2)
    const d = `M0,${f(ya)} C50,${f(ya)} 50,${f(yb)} 100,${f(yb)} L100,${f(yb + hb)} C50,${f(yb + hb)} 50,${f(ya + ha)} 0,${f(ya + ha)} Z`
    const title_ = Dom.svg('title')
    title_.textContent = title
    return Dom.svg('path', { class: cls, d }, title_)
  }

  /** hover figures are the picked ones, as the labels are: shares are of the picked total */
  private static nodeHover(pick: CostPick, n: LaidNode): string {
    const { set } = pick
    const { value, tasks } = pick.node(n.col, n.id)
    if (n.col === 0) return W.hover.activity(set.view, n.label, F.amount(set.view, value), F.pct(value, pick.total), W.hover.base(pick.any))
    if (n.id === 'ok') return W.hover.ok(tasks)
    if (n.id === 'loop') return W.hover.loop(tasks, set.loopRuns, set.loopFails)
    return n.id === 'fin' ? W.hover.fin(set.view) : W.hover.not(set.view)
  }

  private static bandHover(pick: CostPick, b: LaidBand): string {
    const { set } = pick
    const kept = pick.band(b.col, b.from, b.to).on
    const amount = F.amount(set.view, kept)
    const share = F.pct(kept, pick.total)
    if (b.col === 0) {
      const name = set.columns[0].find((n) => n.id === b.from)?.label ?? b.from
      return b.to === 'loop' ? W.hover.toLoop(name, amount, share) : W.hover.toOk(name, amount, share)
    }
    if (b.from === 'ok') return b.to === 'fin' ? W.hover.okFin(amount, share) : W.hover.okNot(amount, share)
    return b.to === 'fin' ? W.hover.loopFin(amount, share) : W.hover.loopNot(amount, share)
  }

  private static table(pick: CostPick, bands: LaidBand[], nodes: LaidNode[]): HTMLElement {
    const { set } = pick
    const name = (col: number, id: string): string => nodes.find((n) => n.col === col && n.id === id)?.label ?? id
    // a table will not shrink below its content, so the hiding sits on a wrapper
    return Dom.el('div', { class: 'tm-sr-only' }, Dom.el('table', { class: 'tm-cost-table' },
      Dom.el('caption', {}, W.table.caption(set.view)),
      Dom.el('thead', {}, Dom.el('tr', {}, ...W.table.headers.map((h) => Dom.el('th', { scope: 'col' }, h)))),
      Dom.el('tbody', {}, ...bands.map((b) => Dom.el('tr', {},
        Dom.el('td', {}, name(b.col, b.from)),
        Dom.el('td', {}, name(b.col + 1, b.to)),
        Dom.el('td', {}, F.amount(set.view, b.value)),
        Dom.el('td', {}, F.pct(b.value, set.total)))))))
  }
}
