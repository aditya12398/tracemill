import { Dom } from '../../../viewer/client/dom'
import { SCORE_PAGE_WORDS as W, SCORE_WORDS } from '../words/score-words'
import type { Behind, ScoreBehind } from './score-behind'
import type { Waterfall, WaterfallPart } from './score-waterfall'

/** The waterfall as rows: each part's drop, and what the logs hold behind it. */
export class ScoreWaterfallView {
  /** `behind` is null where the logs cannot be split the way the score was (one kind of work) */
  static render(waterfall: Waterfall, behind: ScoreBehind | null, usual: number | null, successNote: string | null, basis: (Node | string)[]): HTMLElement {
    const pct = (points: number): number => Math.max(0, Math.min(100, (points / waterfall.span) * 100))
    const table = Dom.el('div', { class: 'tm-wf' })
    table.appendChild(Dom.el('div', { class: 'tm-wf-row tm-wf-head' },
      Dom.el('span', {}, W.partHead),
      ScoreWaterfallView.hinted('span', '', W.pointsHead, W.hints.points),
      Dom.el('span', { class: 'tm-wf-chart' },
        ...waterfall.ticks.map((t) => Dom.el('span', { class: 'tm-wf-tick-label', style: `left:${pct(100 - t)}%` }, String(t)))),
      Dom.el('span', { class: 'tm-wf-behind' }, W.behindHead)))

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
        Dom.el('span', { class: 'tm-wf-name' }, part.label),
        ScoreWaterfallView.hinted('span', 'tm-wf-points', `−${points}`, W.hints.points),
        chart,
        ScoreWaterfallView.behind(behind?.of(part.axis, part.source) ?? null, part, successNote)))
    })

    for (const part of waterfall.missing) {
      const chart = ScoreWaterfallView.chart(waterfall, pct)
      chart.appendChild(Dom.el('span', { class: 'tm-wf-outline', style: `left:${pct(off)}%` }, W.notMeasured))
      table.appendChild(Dom.el('div', { class: 'tm-wf-row tm-wf-missing' },
        Dom.el('span', { class: 'tm-wf-name' }, part.label),
        Dom.el('span', {}),
        chart,
        Dom.el('span', { class: 'tm-wf-behind tm-muted' }, W.missingReason(part.axis, part.source.missingReason))))
    }

    const rest = Dom.el('span', { class: 'tm-wf-rest' })
    if (waterfall.nothing.length) rest.appendChild(document.createTextNode(`${W.takeNothing} `))
    for (const part of waterfall.uncounted) {
      rest.appendChild(ScoreWaterfallView.hinted('span', '', `${W.notCounted(part.label)} `, part.axis === 'efficiency' ? W.hints.efficiency : W.hints.uncounted))
    }
    if (waterfall.unused.length) rest.appendChild(document.createTextNode(W.notInMode(waterfall.unused.map((p) => p.label))))
    table.appendChild(Dom.el('div', { class: 'tm-wf-row tm-wf-others' },
      Dom.el('span', { class: 'tm-wf-name' }, waterfall.nothing.map((p) => p.label).join(', ')),
      rest,
      ScoreWaterfallView.hinted('span', 'tm-wf-behind tm-muted', behind ? W.repeatsNote : '', W.hints.repeats)))

    table.appendChild(ScoreWaterfallView.end(waterfall, pct, usual, basis))
    return table
  }

  private static chart(waterfall: Waterfall, pct: (points: number) => number): HTMLElement {
    return Dom.el('span', { class: 'tm-wf-chart' },
      ...waterfall.ticks.slice(1).map((t) => Dom.el('span', { class: 'tm-wf-grid', 'aria-hidden': 'true', style: `left:${pct(100 - t)}%` })))
  }

  private static behind(found: Behind | null, part: WaterfallPart, successNote: string | null): HTMLElement {
    const cell = Dom.el('div', { class: 'tm-wf-behind' })
    if (part.axis === 'success' && successNote !== null) {
      cell.appendChild(Dom.el('span', { class: 'tm-wf-title' }, successNote))
      return cell
    }
    // no log lines to show for this part: say what it is measured from
    if (found === null) {
      cell.appendChild(Dom.el('span', { class: 'tm-wf-detail' }, SCORE_WORDS.measuredFrom[part.axis]))
      return cell
    }
    cell.appendChild(Dom.el('span', { class: 'tm-wf-title' }, found.title))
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
    const sum = waterfall.drops.reduce((s, p) => s + Number(p.points.toFixed(1)), 0).toFixed(1)
    return Dom.el('div', { class: 'tm-wf-row tm-wf-score' },
      Dom.el('span', { class: 'tm-wf-name' }, W.score),
      value,
      chart,
      Dom.el('span', { class: 'tm-wf-behind tm-muted' },
        Dom.el('span', {}, ...basis),
        ...(sum === waterfall.lost.toFixed(1) || waterfall.drops.length === 0 ? [] : [Dom.el('span', {}, W.rounded(sum))])))
  }

  private static hinted(tag: string, className: string, text: string, hint: string): HTMLElement {
    return Dom.el(tag, { ...(className ? { class: className } : {}), tabindex: '0', title: hint }, text)
  }
}
