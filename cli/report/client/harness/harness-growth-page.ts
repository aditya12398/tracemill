import { Dom } from '../../../viewer/client/dom'
import { CliCommand } from '../cli-command'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { AnswerHeader } from '../ui/answer-header'
import { NextLink } from '../ui/next-link'
import { AnswerHead } from '../ui/templates/answer-head'
import type { BigNumber } from '../ui/templates/template-types'
import { HARNESS_GROWTH_WORDS as W } from '../words/harness-growth-words'
import { HARNESS_WORDS } from '../words/harness-words'
import { GrowthChart } from './growth-chart'
import { GrowthFix } from './growth-fix'
import { GrowthMethod } from './growth-method'
import type { HarnessData, HarnessRound } from './harness-data'
import { HarnessFrame, type SoonPage } from './harness-frame'
import type { HarnessView } from './harness-source'

const MIN_ROUNDS = 3

/** Harness · Growth: is the harness getting better? Four numbers, one rising line with the fixes pinned to it, and the picked fix. */
export class HarnessGrowthPage {
  /** the pin clicked last, so the redraw it causes can give it the focus back */
  private static clicked: string | null = null

  static readonly SOON: SoonPage = {
    question: W.question,
    body: W.soonBody,
    has: (d) => d.baseline !== null || d.rounds.some((r) => r.finished !== null),
  }

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessFrame.open(host, ctx, HarnessGrowthPage.SOON)
    if (view === null) return
    const d = view.data
    const { more: _more, fix: asked, ...query } = ctx.route.query ?? {}
    const rounds = [...d.rounds].sort((a, b) => a.round - b.round)
    const measured = rounds.filter((r) => r.finished !== null)

    if (measured.length < MIN_ROUNDS) {
      host.appendChild(AnswerHeader.render({ question: W.question, headline: HarnessGrowthPage.headline(d), sub: HarnessGrowthPage.sub(d) }))
      host.appendChild(HarnessGrowthPage.early(d, measured, CliCommand.project('gaps', ctx.data.caseName)))
      host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'mistakes', undefined, query))))
      return
    }

    const page = Dom.el('div', { class: 'tm-hg tm-locked' }, ...AnswerHead.render({
      question: W.question,
      answer: HarnessGrowthPage.headline(d),
      numbers: HarnessGrowthPage.numbers(d, rounds),
      more: { id: 'method', title: W.howTitle, body: () => GrowthMethod.body(ctx, view, query, true) },
    }))
    const fix = GrowthFix.pick(d, asked)
    const columns = Dom.el('div', { class: 'tm-hg-cols' }, HarnessGrowthPage.chart(view, query, asked, fix?.id))
    if (fix) columns.appendChild(GrowthFix.render(d, fix, query))
    page.appendChild(columns)
    host.appendChild(page)
  }

  /** "Round 9: 61% of unseen tasks finished, up from 18% with the bare agent." Never shows a baseline that was not measured. */
  static headline(d: HarnessData): string {
    const last = HarnessGrowthPage.lastMeasured(d.rounds)
    if (last === null || last.finished === null) return HARNESS_WORDS.notMeasured
    const now = GrowthChart.pct(last.finished.mean)
    const head = `Round ${last.round}: ${now}% of unseen tasks finished`
    if (d.baseline === null) return `${head}.`
    const base = GrowthChart.pct(d.baseline.finished.mean)
    return `${head}, ${HarnessGrowthPage.way(base, now)} ${base}% with no fixes added.`
  }

  /** under the headline while there are too few rounds for a curve */
  private static sub(d: HarnessData): string {
    if (HarnessGrowthPage.lastMeasured(d.rounds) === null) return W.noFinished
    return d.baseline === null ? `${W.sameModel} ${W.noBaseline}` : W.sameModel
  }

  private static way(from: number, to: number): 'up from' | 'down from' | 'level with' {
    return to > from ? 'up from' : to < from ? 'down from' : 'level with'
  }

  private static lastMeasured(rounds: HarnessRound[]): HarnessRound | null {
    const m = rounds.filter((r) => r.finished !== null).sort((a, b) => a.round - b.round)
    return m.length ? m[m.length - 1] : null
  }

  /** the four big numbers: the latest measured value of each, and where it started */
  private static numbers(d: HarnessData, rounds: HarnessRound[]): BigNumber[] {
    const N = W.numbers
    const number = (words: { label: string; hint: string }, first: number | null, last: number | null, format: (n: number) => string): BigNumber => {
      if (last === null) return { value: '', missing: true, label: words.label, hint: words.hint }
      const label = first === null ? words.label : W.from(words.label, HarnessGrowthPage.way(first, last), format(first))
      return { value: format(last), label, hint: words.hint }
    }
    const share = (n: number): string => `${GrowthChart.pct(n)}%`
    const series = (words: { label: string; hint: string }, pick: (r: HarnessRound) => number | null, format: (n: number) => string): BigNumber => {
      const known = rounds.map(pick).filter((v): v is number => v !== null)
      return number(words, known.length > 1 ? known[0]! : null, known.length ? known[known.length - 1]! : null, format)
    }
    return [
      number(N.finished, d.baseline?.finished.mean ?? null, HarnessGrowthPage.lastMeasured(rounds)?.finished?.mean ?? null, share),
      series(N.tokens, (r) => r.tokensPerFinished, (n) => GrowthChart.compact(n)),
      series(N.repeat, (r) => r.repeatRate, share),
      series(N.code, (r) => r.codeShare, share),
    ]
  }

  /** the chart column; a pin picks its fix on this page */
  private static chart(view: HarnessView, query: Record<string, string>, asked: string | undefined, picked: string | undefined): HTMLElement {
    const chart = GrowthChart.render(view, {
      query,
      compact: true,
      picked,
      // drawn again after a pick: the line is already there, so it does not draw itself twice
      animate: asked === undefined,
      pinLink: (id) => ReportRouter.link('problems', 'growth', undefined, { ...query, fix: id }),
      onPick: (id) => { HarnessGrowthPage.clicked = id },
      focus: HarnessGrowthPage.clicked !== null && HarnessGrowthPage.clicked === asked ? asked : undefined,
    })
    HarnessGrowthPage.clicked = null
    return Dom.el('section', { class: 'tm-hg-chart tm-scroll-own', 'aria-label': W.chartTitle },
      Dom.el('div', { class: 'tm-hg-chart-head' },
        Dom.el('h3', { class: 'tm-h2' }, W.chartTitle),
        Dom.el('a', { class: 'tm-hgrow-stage', href: ReportRouter.link('problems', 'stage', undefined, query) }, W.show)),
      chart)
  }

  /** fewer than 3 rounds: no curve, only the numbers that exist */
  private static early(d: HarnessData, measured: HarnessRound[], gapsCmd: string): HTMLElement {
    const list = Dom.el('ul', { class: 'tm-hgrow-early-list' })
    if (d.baseline) list.appendChild(Dom.el('li', {}, `Agent with no fixes: ${GrowthChart.pct(d.baseline.finished.mean)}% finished (${d.baseline.finished.tasks} tasks × ${d.baseline.finished.runs} runs)`))
    for (const r of measured) if (r.finished) list.appendChild(Dom.el('li', {}, GrowthChart.tip(r)))
    const box = Dom.el('div', { class: 'tm-hgrow-early', role: 'status' },
      Dom.el('p', { class: 'tm-hgrow-early-title' }, Dom.el('span', { class: 'tm-hgrow-early-dot', 'aria-hidden': 'true' }), W.tooEarlyTitle))
    if (list.children.length) box.appendChild(list)
    if (d.baseline === null) box.appendChild(Dom.el('p', { class: 'tm-hgrow-early-note' }, W.noBaseline))
    box.appendChild(Dom.el('p', { class: 'tm-hgrow-early-note' }, W.tooEarlyHint))
    if (measured.length === 0) box.appendChild(Dom.el('p', { class: 'tm-hgrow-early-note' }, W.nowHint(gapsCmd)))
    return box
  }
}
