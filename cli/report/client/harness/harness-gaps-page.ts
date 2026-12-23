import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { CliCommand } from '../cli-command'
import { CopyCommandBox } from '../copy-command-box'
import { ReportRouter } from '../report-router'
import { AnswerHeader } from '../ui/answer-header'
import { EmptyState } from '../ui/empty-state'
import { NextLink } from '../ui/next-link'
import { HARNESS_GAPS_WORDS as W } from '../words/harness-gaps-words'
import { HARNESS_WORDS } from '../words/harness-words'
import type { HarnessGap } from './harness-data'
import { HarnessFrame } from './harness-frame'

const isLimit = (g: HarnessGap): boolean => g.part === 'model-limit'
/** no likely cause yet: listed in one line, not as a gap of its own */
const isUnclear = (g: HarnessGap): boolean => g.part === 'unknown' && g.basis === 'observed'
/** only a replay or a switch-off test with a measured count may say "lost" */
const isProven = (g: HarnessGap): boolean => g.basis !== 'observed' && g.tasksLost !== null

/** Harness · Gaps: a ranked list with a proof strip. Deliberately not a flow diagram. */
export class HarnessGapsPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const view = HarnessFrame.open(host, ctx)
    if (view === null) return
    const gaps = view.data.gaps
    if (gaps.length === 0) {
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody }))
      return
    }
    const all = HarnessGapsPage.rank(gaps)
    const ranked = all.filter((g) => !isUnclear(g))
    const unclear = all.filter(isUnclear)
    host.appendChild(AnswerHeader.render({ question: W.question, headline: HarnessGapsPage.headline(ranked), sub: W.sub }))

    const max = Math.max(1, ...ranked.map((g) => HarnessGapsPage.size(g)))
    const list = Dom.el('div', { class: 'tm-gaps', role: 'list', 'aria-label': W.tableAria })
    list.appendChild(Dom.el('div', { class: 'tm-gaps-head', 'aria-hidden': 'true' },
      ...[W.columns.failure, W.columns.missing, W.columns.tasks, W.columns.proof, W.columns.how].map((c) => Dom.el('span', {}, c))))
    ranked.forEach((g, i) => list.appendChild(HarnessGapsPage.row(g, i, max)))
    if (ranked.length > 0) host.appendChild(list)
    if (unclear.length > 0) host.appendChild(Dom.el('p', { class: 'tm-gaps-note' }, W.unclear(unclear.map((g) => ({ failure: g.failure, tasks: g.tasksHit })))))
    if (ranked.some(isLimit)) host.appendChild(Dom.el('p', { class: 'tm-gaps-note' }, W.modelLimitNote))
    host.appendChild(HarnessGapsPage.table(all))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, W.listAll, ' ', CopyCommandBox.render(CliCommand.project('gaps', ctx.data.caseName))))
    host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'causes', undefined, ctx.route.query))))
  }

  /** proven by tasks lost, then observed by tasks hit, model limits last */
  private static rank(gaps: HarnessGap[]): HarnessGap[] {
    const group = (g: HarnessGap): number => (isLimit(g) ? 2 : isProven(g) ? 0 : 1)
    return [...gaps].sort((a, b) => group(a) - group(b) || HarnessGapsPage.size(b) - HarnessGapsPage.size(a))
  }

  private static size(g: HarnessGap): number {
    return isProven(g) ? g.tasksLost ?? 0 : g.tasksHit
  }

  private static headline(ranked: HarnessGap[]): string {
    const top = ranked.find((g) => isProven(g) && !isLimit(g))
    if (!top) return W.noneProven(ranked.length)
    const how = top.basis === 'replay' ? W.howReplay(top.runs.length) : W.howSwitchOff
    return W.top(top.failure, top.tasksLost ?? 0, how)
  }

  private static row(g: HarnessGap, i: number, max: number): HTMLElement {
    const limit = isLimit(g)
    const proven = isProven(g)
    const detailId = `tm-gaps-detail-${i}`
    const word = W.parts[g.part] ?? g.part
    const barClass = limit ? 'limit' : proven ? 'lost' : 'seen'
    // the fill sits inside a full-width track that clips it, so a bar can never leave its cell
    const bar = Dom.el('span', { class: 'tm-gaps-bar-wrap' },
      Dom.el('span', { class: 'tm-gaps-track', 'aria-hidden': 'true' },
        Dom.el('span', { class: `tm-gaps-bar ${barClass}`, style: `width: ${Math.min(100, Math.round((HarnessGapsPage.size(g) / max) * 100))}%` })),
      Dom.el('span', { class: 'tm-gaps-count' }, proven ? W.lost(g.tasksLost ?? 0) : W.seenIn(g.tasksHit)))
    const proof = g.basis !== 'observed' && g.runs.length > 0
      ? Dom.el('span', { class: 'tm-gaps-proof' },
        Dom.el('span', { class: 'tm-gaps-ticks', 'aria-hidden': 'true' }, ...g.runs.map(() => Dom.el('span', { class: 'tm-gaps-tick' }))),
        Dom.el('span', { class: 'tm-gaps-runs' }, W.runsCount(g.runs.length)))
      : Dom.el('span', { class: 'tm-gaps-proof muted' }, W.noReplay)
    const button = Dom.el('button', { type: 'button', class: `tm-gaps-row${limit ? ' limit' : ''}`, 'aria-expanded': 'false', 'aria-controls': detailId },
      Dom.el('span', { class: 'tm-gaps-failure' }, g.failure),
      Dom.el('span', { class: 'tm-gaps-part' }, Dom.el('span', { class: `tm-gaps-dot ${limit ? 'limit' : 'part'}`, 'aria-hidden': 'true' }), word),
      bar, proof,
      Dom.el('span', { class: `tm-gaps-how${g.basis === 'observed' ? ' muted' : ''}` }, W.basis[g.basis]))
    const detail = Dom.el('div', { id: detailId, class: 'tm-gaps-detail', hidden: '' },
      ...(g.advice === undefined ? [] : [Dom.el('p', { class: 'tm-gaps-advice' }, W.couldHelp(g.advice))]),
      Dom.el('p', { class: 'tm-gaps-runids' }, g.runs.length > 0 ? g.runs.join(' · ') : W.noRuns),
      Dom.el('p', { class: 'tm-gaps-tokens' }, g.tokensSpent === null ? W.tokensNotMeasured : W.tokens(g.tokensSpent)))
    let open = false
    button.addEventListener('click', () => {
      open = !open
      button.setAttribute('aria-expanded', open ? 'true' : 'false')
      if (open) detail.removeAttribute('hidden')
      else detail.setAttribute('hidden', '')
    })
    return Dom.el('div', { class: 'tm-gaps-item', role: 'listitem' }, button, detail)
  }

  private static table(ranked: HarnessGap[]): HTMLElement {
    const num = (n: number | null): string => (n === null ? HARNESS_WORDS.notMeasured : n.toLocaleString('en-US'))
    const rows = ranked.map((g) => Dom.el('tr', {},
      Dom.el('td', {}, g.failure), Dom.el('td', {}, W.parts[g.part] ?? g.part), Dom.el('td', {}, W.basis[g.basis]),
      Dom.el('td', {}, String(g.occurrences)), Dom.el('td', {}, String(g.tasksHit)), Dom.el('td', {}, num(g.tasksLost)),
      Dom.el('td', {}, num(g.tokensSpent)), Dom.el('td', {}, g.runs.length === 0 ? W.noReplay : g.runs.join(', '))))
    return Dom.el('details', { class: 'tm-gaps-table' }, Dom.el('summary', {}, W.tableSummary),
      Dom.el('table', {}, Dom.el('thead', {}, Dom.el('tr', {}, ...W.tableCols.map((c) => Dom.el('th', {}, c)))), Dom.el('tbody', {}, ...rows)))
  }
}
