import { FlowText } from './words/flow-words'
import { SCORE_V093_WORDS } from './words/score-v093-words'
import { EventExport } from '../../../hooks/process/analysis/event-export'
import { GradeHold } from './grade-hold'
import { Dom } from '../../viewer/client/dom'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { HeaderMenus } from './header-menus'
import { FactWords } from './words/fact-words'
import { OverviewCallField } from './overview-call-field'
import { OverviewTopProblems } from './overview-top-problems'
import { OverviewFlowStrip } from './overview-flow-strip'
import { OverviewModel, type OverviewViewData } from './overview-model'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { Motion } from './ui/motion'
import { OVERVIEW_V1_WORDS as V1 } from './words/overview-v1-words'
import { WorkFlowModel, type WorkFlowData } from './work-flow-model'
import { OverviewWords } from './words/overview-words'

/** a loop under this share of the time is not what the page should lead with */
const LOOP_LEADS_PCT = 10

/** Overview landing page: one screen with the score and what to fix, the steps with the loop, and every tool call. */
export class OverviewPage {

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = OverviewModel.build(ctx.data, ctx.events)

    Dom.clear(host)

    const flow = WorkFlowModel.build(ctx.events, ctx.data.config)

    // one screen at 1440 x 900: the score and what to fix, the steps with the loop, every tool call
    const page = Dom.el('div', { class: 'tm-ov-onescreen' })
    host.appendChild(page)
    page.appendChild(OverviewPage.renderHeadline(view, ctx, flow))
    if (flow.steps.length >= 2) {
      page.appendChild(Dom.el('section', { class: 'tm-ov-strip', 'data-block-id': 'overview.flow', 'data-evidence-meaning': V1.meaning.flow },
        Dom.el('h3', { class: 'tm-ofs-title' }, V1.stripTitle),
        Dom.el('p', { class: 'tm-ofs-sub' }, V1.stripSub),
        OverviewFlowStrip.render(flow, ctx),
        ...(flow.agentMs > 0 ? [Dom.el('p', { class: 'tm-ofs-sub' }, `${FlowText.shareBase(flow.agentMs)} ${FlowText.shareRest(flow.agentMs, flow.restMs)}`)] : [])))
    }
    page.appendChild(OverviewCallField.render(ctx))
  }

  /** the loop named in the headline; null when the flow has no loop band */
  private static loopPhrase(flow: WorkFlowData): string | null {
    const band = flow.loopBand
    if (band === null) return null
    const ids = flow.steps.map((s) => s.id)
    const lo = Math.min(ids.indexOf(band.from), ids.indexOf(band.to))
    const hi = Math.max(ids.indexOf(band.from), ids.indexOf(band.to))
    const inBand = new Set(lo >= 0 ? ids.slice(lo, hi + 1) : [])
    const classic = ['Edits code', 'Runs tests', 'Fixes'].every((id) => inBand.has(id))
    return classic ? V1.testLoop : band.label.toLowerCase()
  }

  /** with a big score beside it: the loop when it takes real time, else the step that takes the most; otherwise the old full headline.
      The loop share is the report fact time.loopShare, so it reads the same as on Work. */
  private static headlineText(view: OverviewViewData, ctx: PageContext, flow: WorkFlowData): Node[] {
    const text = (s: string): Node[] => [document.createTextNode(s)]
    const phrase = OverviewPage.loopPhrase(flow)
    const composite = ctx.data.score?.composite
    if (composite === null || composite === undefined) return text(view.headline)
    const facts = FactsView.of(ctx)
    const share = facts.get('time.loopShare')?.value ?? 0
    if (phrase === null || share < LOOP_LEADS_PCT) {
      // the same base as Work and the strip: the agent's step time
      const agent = flow.steps.filter((s) => V1.doing[s.id] !== undefined && s.totalMs > 0 && s.timeShare !== null)
      const top = [...agent].sort((a, b) => b.totalMs - a.totalMs)[0]
      return top === undefined || agent.length < 2 ? text(view.headline) : text(V1.timeSentence(V1.doing[top.id]!, Math.round(top.timeShare! * 100)))
    }
    return share >= 50 ? text(V1.loopSentence(phrase)) : FactText.nodes(FactWords.loopBiggest(phrase), facts)
  }

  /** big plain score, its grade, and its anchor (out of 100, against your usual); null when not scored */
  private static renderScore(ctx: PageContext, flow: WorkFlowData): HTMLElement | null {
    const score = ctx.data.score
    if (!score || score.composite === null) return null
    const value = Math.round(score.composite)
    const big = Dom.el('span', { class: 'tm-ov-big' }, String(value))
    const row = Dom.el('div', { class: 'tm-ov-score' }, big)
    if (score.grade !== null) row.appendChild(Dom.el('span', { class: 'tm-ov-grade' }, score.grade))
    const usual = ctx.data.usualScore
    const diff = usual === null ? 0 : value - Math.round(usual)
    const vs = usual === null ? '' : diff === 0 ? ` · level with your usual ${Math.round(usual)}`
      : ` · ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'point' : 'points'} ${diff > 0 ? 'above' : 'below'} your usual ${Math.round(usual)}`
    if (!Motion.reduced()) {
      // counts up once, the first time it is seen; the final number is in the DOM from the start
      Motion.onVisible(big, () => Motion.run(value + 1, 900, (i) => { big.textContent = String(i) }))
    }
    const means = usual === null ? [] : [Dom.el('p', { class: 'tm-ov-anchor tm-muted' }, SCORE_V093_WORDS.usualMeans)]
    return Dom.el('div', {}, row, Dom.el('p', { class: 'tm-ov-anchor' }, `${V1.bigOutOf}${vs}${score.earlyEstimate ? ' · early estimate' : score.smallSample ? ` · from ${score.counts.inScope} ${score.counts.inScope === 1 ? 'task' : 'tasks'} only` : ''}${OverviewPage.capped(score.composite, score.grade, score.axes)}`), ...means)
  }

  /** why a high score has a lower grade: one weak area holds it back */
  private static capped(composite: number, grade: string | null, axes: { axis: string; score: number | null; weight: number }[]): string {
    const by = GradeHold.by(composite, grade, axes)
    return by === null ? '' : ` · grade held back by ${by}`
  }

  private static renderHeadline(view: OverviewViewData, ctx: PageContext, flow: WorkFlowData): HTMLElement {
    const scoreBlock = OverviewPage.renderScore(ctx, flow)
    const textWrap = Dom.el('div', { class: 'tm-ov-hero-text' },
      Dom.el('p', { class: 'tm-ofs-question' }, V1.question),
      ...(scoreBlock ? [scoreBlock] : []),
      Dom.el('h2', { class: scoreBlock ? 'tm-page-h tm-ov-h' : 'tm-page-h tm-ov-h plain' }, ...OverviewPage.headlineText(view, ctx, flow)),
      OverviewPage.meta(ctx))

    const copyBtn = Dom.el('button', { type: 'button', class: 'tm-btn-primary' }, OverviewWords.COPY_LLM)
    copyBtn.addEventListener('click', () => {
      OverviewPage.copyWithFallback(OverviewPage.buildMarkdown(view, ctx))
      copyBtn.textContent = OverviewWords.COPIED
      const timer = setTimeout(() => { copyBtn.textContent = OverviewWords.COPY_LLM }, 2000)
      if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
        timer.unref()
      }
    })

    const baseName = ctx.data.caseName || 'tracemill'
    const dlMd = Dom.el('button', { type: 'button', class: 'tm-btn-link', style: 'font-size: 12px;' }, OverviewWords.DOWNLOAD_MD)
    dlMd.addEventListener('click', () => {
      HeaderMenus.download(`${baseName}.md`, 'text/markdown', OverviewPage.buildMarkdown(view, ctx))
    })
    const dlCsv = Dom.el('button', { type: 'button', class: 'tm-btn-link', style: 'font-size: 12px;' }, OverviewWords.DOWNLOAD_CSV)
    dlCsv.addEventListener('click', () => {
      HeaderMenus.download(`${baseName}.csv`, 'text/csv', EventExport.csv(ctx.events, ctx.data.config, false))
    })
    const dlXes = Dom.el('button', { type: 'button', class: 'tm-btn-link', style: 'font-size: 12px;' }, OverviewWords.DOWNLOAD_XES)
    dlXes.addEventListener('click', () => {
      HeaderMenus.download(`${baseName}.xes`, 'application/xml', EventExport.xes(ctx.events, ctx.data.config, false, []))
    })

    const dlRow = Dom.el('div', { style: 'display: flex; align-items: center; gap: 12px;' }, dlMd, dlCsv, dlXes)
    textWrap.appendChild(Dom.el('div', { class: 'tm-ov-actions' }, copyBtn, dlRow))

    return Dom.el('section', {
      class: 'tm-ov-hero',
      'data-block-id': 'overview.headline',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.headline'],
    }, textWrap, OverviewTopProblems.render(view.needsAttention, FactsView.of(ctx), Boolean(ctx.data.health?.dbUnreadable), flow.loopBand !== null))
  }

  /** "demo-shop · last 30 days · 26 tasks in 6 sessions · …", every figure from the report facts */
  private static meta(ctx: PageContext): HTMLElement {
    const facts = FactsView.of(ctx)
    const prefix = [ctx.data.caseName, ctx.data.periodLabel].filter(Boolean).map((x) => `${x} · `).join('')
    return Dom.el('p', { class: 'tm-page-sub', style: 'margin: 0;' }, prefix, ...FactText.nodes(FactWords.overviewMeta(facts), facts))
  }

  private static buildMarkdown(view: OverviewViewData, ctx: PageContext): string {
    const lines = [
      `# ${ctx.data.caseName || 'Tracemill Report'}`,
      '',
      view.headline,
      view.meta,
      '',
      '## Key numbers',
      ...view.kpis.map((k) => `- ${k.label}: ${k.value} (${k.trend})`),
      '',
      '## Needs attention',
      ...(view.needsAttention.length
        ? view.needsAttention.map((m) => `- ${m.title}: ${m.detail} (${m.stat})`)
        : ['None.']),
    ]
    return `${lines.join('\n')}\n`
  }

  private static copyWithFallback(text: string): void {
    if (typeof navigator !== 'undefined' && navigator?.clipboard && typeof navigator.clipboard.writeText === 'function') {
      HeaderMenus.copy(text)
      return
    }
    if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') return
    const ta = Dom.el('textarea', { readonly: '', style: 'position: fixed; left: -9999px;' }) as HTMLTextAreaElement
    ta.value = text
    document.body.appendChild(ta)
    ta.select?.()
    try {
      document.execCommand('copy')
    } catch {
      /* ignore unavailable copy command */
    }
    ta.remove()
  }
}
