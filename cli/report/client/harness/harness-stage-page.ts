import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { ReportRouter } from '../report-router'
import { TerminalPanel } from '../ui/terminal-panel'
import { Motion } from '../ui/motion'
import { HARNESS_GROWTH_WORDS as W } from '../words/harness-growth-words'
import { HARNESS_WORDS } from '../words/harness-words'
import { HARNESS_GAPS_WORDS } from '../words/harness-gaps-words'
import { GrowthChart } from './growth-chart'
import type { HarnessData, HarnessFix, HarnessGap } from './harness-data'
import { HarnessFrame } from './harness-frame'
import { HarnessGrowthPage } from './harness-growth-page'
import type { HarnessView } from './harness-source'

const SCREENS = 4
const MAX_CODE_LINES = 14

interface Screen {
  headline: string
  sub: string
  body: HTMLElement
  /** runs when the screen is shown, for the one motion on it */
  start?: () => void
}

/** Harness · Stage: four full-screen slides for showing the harness live. Arrow keys move, Esc leaves. */
export class HarnessStagePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    // the frame decides: nothing real -> coming soon; data -> its line or tag, which this view puts top left of the slide
    const probe = Dom.el('div')
    const view = HarnessFrame.open(probe, ctx, HarnessGrowthPage.SOON)
    if (view === null) {
      host.appendChild(Dom.el('div', { class: 'tm-stage-empty' }, ...Array.from(probe.children)))
      return
    }
    const tag = probe.children[0] as HTMLElement
    const query = ctx.route.query
    const index = HarnessStagePage.index(ctx.route.id)
    const screen = HarnessStagePage.screen(view, index, query)
    const label = `${index} of ${SCREENS}: ${screen.headline}`

    const slide = Dom.el('section', { class: 'tm-stage-slide', role: 'region', 'aria-roledescription': 'slide', 'aria-label': label },
      Dom.el('div', { class: 'tm-stage-top' }, tag, Dom.el('span', { class: 'tm-stage-count mono' }, `${index} / ${SCREENS}`)),
      Dom.el('h2', { class: 'tm-stage-h' }, screen.headline),
      Dom.el('p', { class: 'tm-stage-sub' }, screen.sub),
      Dom.el('div', { class: 'tm-stage-body' }, screen.body),
      Dom.el('p', { class: 'tm-stage-keys' }, W.stage.leave))
    const live = Dom.el('p', { class: 'tm-stage-sr', role: 'status', 'aria-live': 'polite' }, label)
    host.appendChild(Dom.el('div', { class: 'tm-stage' }, slide, live))

    const go = (to: number): void => ctx.navigate(ReportRouter.link('problems', 'stage', String(to), query))
    if (typeof window !== 'undefined') {
      window.onkeydown = (e: KeyboardEvent) => {
        const next = (): void => { if (index < SCREENS) go(index + 1) }
        const prev = (): void => { if (index > 1) go(index - 1) }
        if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault?.(); next() }
        else if (e.key === 'ArrowLeft') { e.preventDefault?.(); prev() }
        else if (e.key === 'Home') { e.preventDefault?.(); if (index !== 1) go(1) }
        else if (e.key === 'Escape') ctx.navigate(ReportRouter.link('problems', 'growth', undefined, query))
      }
    }
    if (screen.start) {
      const start = screen.start
      Motion.onVisible(slide, start)
    }
  }

  /** the screen number from the route, 1..4 */
  private static index(id: string | undefined): number {
    const n = Number.parseInt(id ?? '1', 10)
    return Number.isFinite(n) ? Math.min(SCREENS, Math.max(1, n)) : 1
  }

  private static screen(view: HarnessView, index: number, query: Record<string, string> | undefined): Screen {
    if (index === 2) return HarnessStagePage.gaps(view.data)
    if (index === 3) return HarnessStagePage.fix(view.data)
    if (index === 4) return HarnessStagePage.before(view.data)
    const d = view.data
    return {
      headline: HarnessGrowthPage.headline(d),
      sub: W.sameModel,
      body: GrowthChart.render(view, { query, links: false }),
    }
  }

  /** screen 2: the three most common gaps as large ranked bars */
  private static gaps(d: HarnessData): Screen {
    const top = [...d.gaps].sort((a, b) => b.tasksHit - a.tasksHit || b.occurrences - a.occurrences).slice(0, 3)
    const most = top.length ? top[0].tasksHit : 1
    const list = Dom.el('ol', { class: 'tm-stage-gaps' })
    for (const g of top) {
      const neutral = g.part === 'model-limit'
      list.appendChild(Dom.el('li', { class: neutral ? 'tm-stage-gap neutral' : 'tm-stage-gap' },
        Dom.el('span', { class: 'tm-stage-gap-name' }, g.failure),
        Dom.el('span', { class: 'tm-stage-gap-track' },
          Dom.el('span', { class: 'tm-stage-gap-bar', style: `width:${Math.max(2, (g.tasksHit / most) * 100)}%` })),
        Dom.el('span', { class: 'tm-stage-gap-count mono' }, HarnessStagePage.gapCount(g)),
        Dom.el('span', { class: 'tm-stage-gap-basis' }, Dom.el('span', { class: 'tm-stage-dot', 'aria-hidden': 'true' }), HARNESS_GAPS_WORDS.basis[g.basis] ?? g.basis)))
    }
    if (top.length === 0) list.appendChild(Dom.el('li', { class: 'tm-stage-gap' }, W.stage.noGaps))
    return { headline: W.stage.gapsHeadline, sub: W.stage.gapsSub, body: list }
  }

  /** always "seen in N tasks" (the bar's length); only replay or switch-off with a count may add "lost" */
  private static gapCount(g: HarnessGap): string {
    const seen = `seen in ${g.tasksHit} tasks`
    if ((g.basis === 'replay' || g.basis === 'switch-off') && g.tasksLost !== null) return `${seen}, ${g.tasksLost} lost`
    return seen
  }

  /** screen 3: the proven fix with the largest gain on unseen tasks, with its code */
  private static fix(d: HarnessData): Screen {
    const best = HarnessStagePage.bestFix(d)
    if (best === null) return { headline: W.stage.noFixTitle, sub: W.stage.noFixSub, body: Dom.el('div') }
    const lines = best.fix.code.replace(/\n$/, '').split('\n')
    const shown = lines.slice(0, MAX_CODE_LINES)
    if (lines.length > shown.length) shown.push('…')
    const term = TerminalPanel.render({ title: best.fix.title, lines: shown.map((l) => [{ text: l === '' ? ' ' : l, tone: 'ink' as const }]) })
    const body = Dom.el('div', { class: 'tm-stage-fix' }, term.el,
      Dom.el('p', { class: 'tm-stage-gain mono' }, `${best.before}% → ${best.after}%`),
      Dom.el('p', { class: 'tm-stage-gain-note' }, 'unseen tasks finished, before and after this fix'))
    return { headline: best.fix.title, sub: `Level ${best.fix.level} fix, round ${best.fix.addedRound}. It helped unseen tasks the most.`, body, start: term.play }
  }

  private static bestFix(d: HarnessData): { fix: HarnessFix; before: number; after: number } | null {
    let best: { fix: HarnessFix; before: number; after: number } | null = null
    for (const fix of d.fixes) {
      if ((fix.status !== 'proven' && fix.status !== 'enforced') || fix.addedRound === null || fix.observed.unseen === null) continue
      const prior = d.rounds.find((r) => r.round === (fix.addedRound as number) - 1)
      if (!prior || prior.finished === null) continue
      const before = GrowthChart.pct(prior.finished.mean)
      const after = GrowthChart.pct(fix.observed.unseen.mean)
      if (best === null || after - before > best.after - best.before) best = { fix, before, after }
    }
    return best
  }

  /** screen 4: bare agent against today, as two very large numbers */
  private static before(d: HarnessData): Screen {
    const last = [...d.rounds].filter((r) => r.finished !== null).sort((a, b) => a.round - b.round).pop()
    if (!last || !last.finished) return { headline: HARNESS_WORDS.notMeasured, sub: W.noFinished, body: Dom.el('div') }
    const now = GrowthChart.pct(last.finished.mean)
    const big = (label: string, value: string, today: boolean): HTMLElement => Dom.el('div', { class: today ? 'tm-stage-big today' : 'tm-stage-big' },
      Dom.el('span', { class: 'tm-stage-big-n mono' }, value),
      Dom.el('span', { class: 'tm-stage-big-l' }, label))
    const size = `${last.finished.tasks} tasks × ${last.finished.runs} runs.`
    if (d.baseline === null) {
      return { headline: `${now}% of unseen tasks finished today.`, sub: `${W.stage.noBaselineSub} ${size}`, body: Dom.el('div', { class: 'tm-stage-bigs' }, big(`${W.stage.beforeToday}, round ${last.round}`, `${now}%`, true)) }
    }
    const base = GrowthChart.pct(d.baseline.finished.mean)
    const diff = now - base
    const headline = diff > 0 ? `${diff} points more unseen tasks finished.` : diff < 0 ? `${-diff} points fewer unseen tasks finished.` : 'The same share of unseen tasks finished.'
    return {
      headline,
      sub: `${W.sameModel} ${size}`,
      body: Dom.el('div', { class: 'tm-stage-bigs' },
        big(W.stage.beforeBare, `${base}%`, false),
        Dom.el('span', { class: 'tm-stage-arrow', 'aria-hidden': 'true' }, '→'),
        big(`${W.stage.beforeToday}, round ${last.round}`, `${now}%`, true)),
    }
  }
}
