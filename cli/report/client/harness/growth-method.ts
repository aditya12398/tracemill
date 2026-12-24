import { Dom } from '../../../viewer/client/dom'
import { CliCommand } from '../cli-command'
import { HarnessName } from '../harness-name'
import { ModelName } from '../model-name'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { NextLink } from '../ui/next-link'
import { HARNESS_GROWTH_WORDS as W } from '../words/harness-growth-words'
import { HARNESS_WORDS } from '../words/harness-words'
import { GrowthChart } from './growth-chart'
import type { HarnessData, HarnessRound } from './harness-data'
import type { HarnessView } from './harness-source'

interface Strip {
  label: string
  meaning: string
  color: string
  values: Array<number | null>
  format: (n: number) => string
}

/** "How this is worked out": everything behind the growth page's numbers, shown in the side panel. */
export class GrowthMethod {
  static body(ctx: PageContext, view: HarnessView, query: Record<string, string>, fullScreen: boolean): HTMLElement {
    const d = view.data
    const rounds = [...d.rounds].sort((a, b) => a.round - b.round)
    const box = Dom.el('div', { class: 'tm-hg-method' })
    const say = (text: string): void => { box.appendChild(Dom.el('p', {}, text)) }
    const head = (text: string): void => { box.appendChild(Dom.el('h3', {}, text)) }
    if (view.example) say(HARNESS_WORDS.soon)
    say(W.ranWith(HarnessName.of(d.harness), ModelName.inText(d.model)))
    say(GrowthMethod.summary(d))
    for (const [title, cls, removed] of [[W.kept, 'tm-hg-kept', false], [W.removed, 'tm-hg-removed', true]] as const) {
      const fixes = d.fixes.filter((f) => removed ? f.status === 'removed' || f.status === 'rejected' : f.status === 'proven' || f.status === 'enforced')
      if (!fixes.length) continue
      head(title)
      box.appendChild(Dom.el('ul', { class: cls }, ...fixes.map((f) => Dom.el('li', {},
        Dom.el('a', { href: ReportRouter.link('problems', 'growth', undefined, { ...query, fix: f.id }) }, f.title)))))
    }
    head(W.perRound)
    for (const part of [GrowthMethod.strips(rounds), GrowthMethod.footnote(rounds), GrowthMethod.table(d, rounds)]) box.appendChild(part)
    if (fullScreen) box.appendChild(Dom.el('p', {}, Dom.el('a', { href: ReportRouter.link('problems', 'stage', undefined, query) }, W.show)))
    if (view.example) say(W.nowHint(CliCommand.project('gaps', ctx.data.caseName)))
    box.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'mistakes', undefined, query))))
    return box
  }

  /** kept and removed fixes, what was held the same and how wide the spread is */
  private static summary(d: HarnessData): string {
    const last = [...d.rounds].filter((r) => r.finished !== null).sort((a, b) => a.round - b.round).pop()
    if (!last?.finished) return W.noFinished
    const kept = d.fixes.filter((f) => f.status === 'proven' || f.status === 'enforced').length
    const removed = d.fixes.filter((f) => f.status === 'removed' || f.status === 'rejected').length
    const parts = [`${kept} ${kept === 1 ? 'fix' : 'fixes'} kept, ${removed} removed.`, W.sameModel, W.spread(last.finished.runs)]
    if (d.baseline === null) parts.push(W.noBaseline)
    return parts.join(' ')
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
      if (known.length > 0) row.appendChild(GrowthMethod.spark(rounds, s, max))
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
