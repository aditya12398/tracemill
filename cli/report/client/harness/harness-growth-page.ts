import { Dom } from '../../../viewer/client/dom'
import { CliCommand } from '../cli-command'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { AnswerHeader } from '../ui/answer-header'
import { NextLink } from '../ui/next-link'
import { HARNESS_GROWTH_WORDS as W } from '../words/harness-growth-words'
import { HARNESS_WORDS } from '../words/harness-words'
import { GrowthChart } from './growth-chart'
import type { HarnessData, HarnessRound } from './harness-data'
import { HarnessFrame } from './harness-frame'

const MIN_ROUNDS = 3

interface Strip {
  label: string
  meaning: string
  color: string
  values: Array<number | null>
  format: (n: number) => string
}

/** Harness · Growth: is the harness getting better? One rising line with the fixes pinned to it. */
export class HarnessGrowthPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessFrame.open(host, ctx)
    if (view === null) return
    const d = view.data
    const query = ctx.route.query
    const rounds = [...d.rounds].sort((a, b) => a.round - b.round)
    const measured = rounds.filter((r) => r.finished !== null)
    if (measured.length === 0 && d.baseline === null) {
      // nothing added and tested yet: one plain line and the command to use now, said once
      host.appendChild(AnswerHeader.render({ question: W.question, headline: W.notInVersion, sub: W.forNow(CliCommand.project('gaps', ctx.data.caseName)) }))
      host.appendChild(HarnessFrame.sampleLink(ctx))
      host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'mistakes', undefined, query))))
      return
    }

    // the full-screen view is offered only when there is a chart to show in it
    const head = Dom.el('div', { class: 'tm-hgrow-head' },
      AnswerHeader.render({ question: W.question, headline: HarnessGrowthPage.headline(d), sub: HarnessGrowthPage.sub(d) }),
      ...(measured.length >= MIN_ROUNDS ? [Dom.el('a', { class: 'tm-hgrow-stage', href: ReportRouter.link('problems', 'stage', undefined, query) }, W.show)] : []))
    host.appendChild(head)

    if (measured.length < MIN_ROUNDS) {
      host.appendChild(HarnessGrowthPage.early(d, measured, CliCommand.project('gaps', ctx.data.caseName)))
    } else {
      host.appendChild(GrowthChart.render(view, { query }))
      host.appendChild(HarnessGrowthPage.strips(rounds))
      host.appendChild(HarnessGrowthPage.footnote(rounds))
      host.appendChild(HarnessGrowthPage.table(d, rounds))
    }
    host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'mistakes', undefined, query))))
  }

  /** "Round 9: 61% of unseen tasks finished, up from 18% with the bare agent." Never shows a baseline that was not measured. */
  static headline(d: HarnessData): string {
    const last = HarnessGrowthPage.lastMeasured(d.rounds)
    if (last === null || last.finished === null) return HARNESS_WORDS.notMeasured
    const now = GrowthChart.pct(last.finished.mean)
    const head = `Round ${last.round}: ${now}% of unseen tasks finished`
    if (d.baseline === null) return `${head}.`
    const base = GrowthChart.pct(d.baseline.finished.mean)
    const way = now > base ? 'up from' : now < base ? 'down from' : 'level with'
    return `${head}, ${way} ${base}% with no fixes added.`
  }

  static sub(d: HarnessData): string {
    const last = HarnessGrowthPage.lastMeasured(d.rounds)
    if (last === null || last.finished === null) return W.noFinished
    const kept = d.fixes.filter((f) => f.status === 'proven' || f.status === 'enforced').length
    const removed = d.fixes.filter((f) => f.status === 'removed' || f.status === 'rejected').length
    const parts = [`${kept} ${kept === 1 ? 'fix' : 'fixes'} kept, ${removed} removed.`, W.sameModel,
      `The band shows the spread across ${last.finished.runs} runs.`]
    if (d.baseline === null) parts.push(W.noBaseline)
    return parts.join(' ')
  }

  private static lastMeasured(rounds: HarnessRound[]): HarnessRound | null {
    const m = rounds.filter((r) => r.finished !== null).sort((a, b) => a.round - b.round)
    return m.length ? m[m.length - 1] : null
  }

  /** fewer than 3 rounds: no curve, only the numbers that exist */
  private static early(d: HarnessData, measured: HarnessRound[], gapsCmd: string): HTMLElement {
    const list = Dom.el('ul', { class: 'tm-hgrow-early-list' })
    if (d.baseline) list.appendChild(Dom.el('li', {}, `Agent with no fixes: ${GrowthChart.pct(d.baseline.finished.mean)}% finished (${d.baseline.finished.tasks} tasks × ${d.baseline.finished.runs} runs)`))
    for (const r of measured) if (r.finished) list.appendChild(Dom.el('li', {}, GrowthChart.tip(r)))
    const box = Dom.el('div', { class: 'tm-hgrow-early', role: 'status' },
      Dom.el('p', { class: 'tm-hgrow-early-title' }, Dom.el('span', { class: 'tm-hgrow-early-dot', 'aria-hidden': 'true' }), measured.length === 0 && d.baseline === null ? W.notInVersionTitle : W.tooEarlyTitle))
    if (list.children.length) box.appendChild(list)
    if (d.baseline === null) box.appendChild(Dom.el('p', { class: 'tm-hgrow-early-note' }, W.noBaseline))
    box.appendChild(Dom.el('p', { class: 'tm-hgrow-early-note' }, W.tooEarlyHint))
    if (measured.length === 0) box.appendChild(Dom.el('p', { class: 'tm-hgrow-early-note' }, W.nowHint(gapsCmd)))
    return box
  }

  /** three strips on the chart's own x axis */
  private static strips(rounds: HarnessRound[]): HTMLElement {
    const S = W.strips
    const defs: Strip[] = [
      { ...S.tokens, color: 'var(--accent)', values: rounds.map((r) => r.tokensPerFinished), format: (n) => GrowthChart.compact(n) },
      { ...S.repeat, color: 'var(--accent)', values: rounds.map((r) => r.repeatRate), format: (n) => `${GrowthChart.pct(n)}%` },
      { ...S.code, color: 'var(--good)', values: rounds.map((r) => r.codeShare), format: (n) => `${GrowthChart.pct(n)}%` },
    ]
    const max = GrowthChart.maxRound(rounds)
    const box = Dom.el('div', { class: 'tm-hgrow-strips' })
    for (const s of defs) {
      const known = s.values.map((v, i) => ({ v, round: rounds[i].round })).filter((p): p is { v: number; round: number } => p.v !== null)
      const row = Dom.el('div', { class: 'tm-hgrow-strip' })
      const change = known.length === 0 ? HARNESS_WORDS.notMeasured
        : known.length === 1 ? s.format(known[0].v) : `${s.format(known[0].v)} → ${s.format(known[known.length - 1].v)}`
      row.appendChild(Dom.el('div', { class: 'tm-hgrow-strip-text' },
        Dom.el('span', { class: 'tm-hgrow-strip-label' }, s.label),
        Dom.el('span', { class: known.length === 0 ? 'tm-hgrow-strip-change none' : 'tm-hgrow-strip-change' }, change),
        Dom.el('span', { class: 'tm-hgrow-strip-meaning' }, s.meaning)))
      if (known.length > 0) row.appendChild(HarnessGrowthPage.spark(rounds, s, max))
      box.appendChild(row)
    }
    return box
  }

  /** a 2 px line, drawn per run of known values so a missing round leaves a gap */
  private static spark(rounds: HarnessRound[], s: Strip, max: number): SVGElement {
    const known = s.values.filter((v): v is number => v !== null)
    const lo = Math.min(...known)
    const hi = Math.max(...known)
    const h = 36
    const yOf = (v: number): number => (hi === lo ? h / 2 : 4 + (h - 8) * (1 - (v - lo) / (hi - lo)))
    const runs: string[] = []
    let cur = ''
    rounds.forEach((r, i) => {
      const v = s.values[i]
      if (v === null) {
        if (cur) runs.push(cur)
        cur = ''
        return
      }
      cur += `${cur ? ' L' : 'M'}${GrowthChart.x(r.round, max)} ${yOf(v)}`
    })
    if (cur) runs.push(cur)
    return Dom.svg('svg', { class: 'tm-hgrow-spark', viewBox: `0 0 ${GrowthChart.WIDTH} ${h}`, role: 'img', 'aria-label': `${s.label}: ${s.meaning}` },
      Dom.svg('path', { d: runs.join(' '), fill: 'none', stroke: s.color, 'stroke-width': '2', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
  }

  private static footnote(rounds: HarnessRound[]): HTMLElement {
    const learned = rounds.filter((r) => r.learningTokens !== null)
    let text = W.footnote
    if (learned.length > 0) {
      const sum = learned.reduce((n, r) => n + (r.learningTokens as number), 0)
      text += ` Learning cost: ${sum.toLocaleString('en-US')} tokens over ${learned.length} rounds, included in the token line.`
    }
    return Dom.el('p', { class: 'tm-hgrow-foot' }, text)
  }

  private static table(d: HarnessData, rounds: HarnessRound[]): HTMLElement {
    const H = W.tableHead
    const none = HARNESS_WORDS.notMeasured
    const title = (id: string): string => d.fixes.find((f) => f.id === id)?.title ?? id
    const th = (s: string): HTMLElement => Dom.el('th', { scope: 'col' }, s)
    const head = Dom.el('tr', {}, th(H.round), th(H.finished), th(H.lift), th(H.tokens), th(H.repeat), th(H.code), th(H.fixes))
    const body = Dom.el('tbody', {})
    for (const r of rounds) {
      const f = r.finished
      const lift = r.lift === null ? none : `${r.lift.mean >= 0 ? '+' : '−'}${Math.abs(GrowthChart.pct(r.lift.mean))} points`
      body.appendChild(Dom.el('tr', {},
        Dom.el('td', { class: 'mono' }, String(r.round)),
        Dom.el('td', { class: 'mono' }, f === null ? none : `${GrowthChart.pct(f.mean)}% (${GrowthChart.pct(f.lo)}–${GrowthChart.pct(f.hi)}%), ${f.tasks} × ${f.runs}`),
        Dom.el('td', { class: 'mono' }, lift),
        Dom.el('td', { class: 'mono' }, r.tokensPerFinished === null ? none : r.tokensPerFinished.toLocaleString('en-US')),
        Dom.el('td', { class: 'mono' }, r.repeatRate === null ? none : `${GrowthChart.pct(r.repeatRate)}%`),
        Dom.el('td', { class: 'mono' }, r.codeShare === null ? none : `${GrowthChart.pct(r.codeShare)}%`),
        Dom.el('td', {}, r.fixIds.length ? r.fixIds.map(title).join(', ') : W.noFixes)))
    }
    return Dom.el('details', { class: 'tm-hgrow-table' },
      Dom.el('summary', {}, W.showTable),
      Dom.el('table', {}, Dom.el('thead', {}, head), body))
  }
}
