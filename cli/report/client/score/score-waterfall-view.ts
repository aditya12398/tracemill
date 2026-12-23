import { Dom } from '../../../viewer/client/dom'
import { SCORE_PAGE_WORDS as W } from '../words/score-words'
import type { Behind, ScoreBehind } from './score-behind'
import type { Waterfall, WaterfallPart } from './score-waterfall'

/** The waterfall as rows: each part's drop, and what the logs hold behind it. */
export class ScoreWaterfallView {
  /** `behind` is null where the logs cannot be split the way the score was (one kind of work) */
  /** `name` draws a part's name as the way into its detail; `head` is the title over the lines from the logs */
  static render(waterfall: Waterfall, behind: ScoreBehind | null, usual: number | null, basis: (Node | string)[], name: (part: WaterfallPart, label?: string) => HTMLElement, head: string): HTMLElement {
    const pct = (points: number): number => Math.max(0, Math.min(100, (points / waterfall.span) * 100))
    const table = Dom.el('div', { class: 'tm-wf' })
    table.appendChild(Dom.el('div', { class: 'tm-wf-row tm-wf-head' },
      Dom.el('span', {}, W.partHead),
      ScoreWaterfallView.hinted('span', '', W.pointsHead, W.hints.points),
      Dom.el('span', { class: 'tm-wf-chart' },
        ...waterfall.ticks.map((t) => Dom.el('span', { class: 'tm-wf-tick-label', style: `left:${pct(100 - t)}%` }, String(t)))),
      Dom.el('span', { class: 'tm-wf-behind' }, head)))

    let off = 0
    waterfall.drops.forEach((part, i) => {
      const from = off
      off += part.points
      const points = part.points.toFixed(1)
      const hint = W.hints.bar(part.label, Math.round(part.score!), Math.round(part.weight), points)
      const chart = ScoreWaterfallView.chart(waterfall, pct)
      chart.appendChild(Dom.el('span', { class: 'tm-wf-bar', role: 'img', tabindex: '0', 'aria-label': hint, title: hint, style: `left:${pct(from)}%;width:${pct(part.points)}%` }))
      // the last one runs on past the line of parts with nothing off, to the score
      const last = i === waterfall.drops.length - 1 && waterfall.missing.length === 0
      chart.appendChild(Dom.el('span', { class: 'tm-wf-link', 'aria-hidden': 'true', style: `left:${pct(off)}%${last ? ';height:calc(50% + 39px)' : ''}` }))
      table.appendChild(Dom.el('div', { class: i === 0 ? 'tm-wf-row tm-wf-drop first' : 'tm-wf-row tm-wf-drop' },
        Dom.el('span', { class: 'tm-wf-name' }, name(part)),
        ScoreWaterfallView.hinted('span', 'tm-wf-points', `−${points}`, W.hints.points),
        chart,
        ScoreWaterfallView.behind(behind?.of(part.axis, part.source) ?? null, part)))
    })

    for (const part of waterfall.missing) {
      const chart = ScoreWaterfallView.chart(waterfall, pct)
      chart.appendChild(Dom.el('span', { class: 'tm-wf-outline', style: `left:${pct(off)}%` }, W.notMeasured))
      table.appendChild(Dom.el('div', { class: 'tm-wf-row tm-wf-missing' },
        Dom.el('span', { class: 'tm-wf-name' }, name(part)),
        Dom.el('span', {}),
        chart,
        Dom.el('span', { class: 'tm-wf-behind tm-muted' }, part.reason ?? W.missingReason(part.axis))))
    }

    const rest = Dom.el('span', { class: 'tm-wf-rest' })
    if (waterfall.nothing.length) rest.appendChild(document.createTextNode(`${W.takeNothing} `))
    for (const part of waterfall.uncounted) {
      const open = name(part, W.notCounted(part.label))
      open.setAttribute('title', part.axis === 'efficiency' ? W.hints.efficiency : W.hints.uncounted)
      rest.appendChild(open)
      rest.appendChild(document.createTextNode(' '))
    }
    if (waterfall.unused.length) {
      rest.appendChild(document.createTextNode(`${W.notInMode} `))
      waterfall.unused.forEach((part, i) => {
        if (i > 0) rest.appendChild(document.createTextNode(', '))
        rest.appendChild(name(part))
      })
      rest.appendChild(document.createTextNode('.'))
    }
    table.appendChild(Dom.el('div', { class: 'tm-wf-row tm-wf-others' },
      Dom.el('span', { class: 'tm-wf-name' }, ...waterfall.nothing.flatMap((p, i) => (i === 0 ? [name(p)] : [', ', name(p)]))),
      rest,
      ScoreWaterfallView.hinted('span', 'tm-wf-behind tm-muted', behind ? W.repeatsNote : '', W.hints.repeats)))

    table.appendChild(ScoreWaterfallView.end(waterfall, pct, usual, basis))
    return table
  }

  private static chart(waterfall: Waterfall, pct: (points: number) => number): HTMLElement {
    return Dom.el('span', { class: 'tm-wf-chart' },
      ...waterfall.ticks.slice(1).map((t) => Dom.el('span', { class: 'tm-wf-grid', 'aria-hidden': 'true', style: `left:${pct(100 - t)}%` })))
  }

  private static behind(found: Behind | null, part: WaterfallPart): HTMLElement {
    const cell = Dom.el('div', { class: 'tm-wf-behind' })
    // no log lines to show for this part: say what it is measured from
    if (found === null) {
      cell.appendChild(Dom.el('span', { class: 'tm-wf-detail' }, W.measuredFrom(part.axis, part.weight > 0)))
      return cell
    }
    cell.appendChild(ScoreWaterfallView.hinted('span', 'tm-wf-title', found.title, W.hints.behind))
    if (found.detail.length) {
      const line = Dom.el('span', { class: 'tm-wf-detail' })
      found.detail.forEach((piece, i) => {
        if (i > 0) line.appendChild(document.createTextNode(' · '))
        const text = i === 0 ? piece.text.charAt(0).toUpperCase() + piece.text.slice(1) : piece.text
        line.appendChild(piece.hint ? ScoreWaterfallView.hinted('span', '', text, piece.hint) : document.createTextNode(text))
      })
      cell.appendChild(line)
    }
    if (found.repeat) {
      const { n, of, unit } = found.repeat
      cell.appendChild(Dom.el('span', { class: 'tm-wf-repeat', tabindex: '0', title: W.hints.repeats },
        Dom.el('span', { class: 'tm-wf-track', 'aria-hidden': 'true' }, Dom.el('span', { style: `width:${of ? (n / of) * 100 : 0}%` })),
        Dom.el('span', {}, W.repeatShare(n, of, unit))))
    }
    return cell
  }

  private static end(waterfall: Waterfall, pct: (points: number) => number, usual: number | null, basis: (Node | string)[]): HTMLElement {
    const at = pct(100 - waterfall.score)
    const chart = ScoreWaterfallView.chart(waterfall, pct)
    chart.appendChild(Dom.el('span', { class: 'tm-wf-you', style: `left:${at}%` }, W.you))
    const value = Dom.el('span', { class: 'tm-wf-total' },
      ScoreWaterfallView.hinted('span', 'tm-wf-number', String(Math.round(waterfall.score)), W.hints.score))
    if (usual !== null) value.appendChild(ScoreWaterfallView.hinted('span', 'tm-wf-usual', W.usual(Math.round(usual)), W.hints.usual))
    const sum = waterfall.drops.reduce((s, p) => s + Number(p.points.toFixed(1)), 0)
    return Dom.el('div', { class: 'tm-wf-row tm-wf-score' },
      Dom.el('span', { class: 'tm-wf-name' }, W.score),
      value,
      chart,
      Dom.el('span', { class: 'tm-wf-behind tm-muted' },
        Dom.el('span', {}, ...basis),
        ...ScoreWaterfallView.gap(waterfall, sum)))
  }

  /** why the drops above do not add up to the points lost: a floor value held back, or rounding */
  private static gap(waterfall: Waterfall, sum: number): HTMLElement[] {
    if (waterfall.held > 0) {
      return [Dom.el('span', {}, W.held(waterfall.missing.filter((p) => p.weight > 0).map((p) => p.label), waterfall.held.toFixed(1)))]
    }
    const off = Math.abs(sum - waterfall.lost)
    // anything wider than rounding can make is not called rounding
    return waterfall.drops.length === 0 || sum.toFixed(1) === waterfall.lost.toFixed(1) || off > 0.5 ? [] : [Dom.el('span', {}, W.rounded(sum.toFixed(1)))]
  }

  private static hinted(tag: string, className: string, text: string, hint: string): HTMLElement {
    return Dom.el(tag, { ...(className ? { class: className } : {}), tabindex: '0', title: hint }, text)
  }
}
