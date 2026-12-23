import { EventExport } from '../../../hooks/process/analysis/event-export'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { GradeHold } from './grade-hold'
import { HeaderMenus } from './header-menus'
import { OverviewCallField } from './overview-call-field'
import { OverviewFlowStrip } from './overview-flow-strip'
import { OverviewModel, type MustFixRow } from './overview-model'
import { OverviewTopProblems } from './overview-top-problems'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { AnswerPage } from './ui/templates/answer-page'
import type { AnswerSpec, BigNumber } from './ui/templates/template-types'
import { FactWords } from './words/fact-words'
import { FlowText } from './words/flow-words'
import { OVERVIEW_V1_WORDS as V1 } from './words/overview-v1-words'
import { OverviewWords } from './words/overview-words'
import { SCORE_V093_WORDS } from './words/score-v093-words'
import { WorkFlowModel, type WorkFlowData } from './work-flow-model'

/** Overview: how the agent is doing, four numbers, what to fix beside every call, and what it does. */
export class OverviewPage {
  /** said in the side panel: the test loop is how work gets to a pass; it is watched, not listed as a fault */
  static readonly LOOP_NOTE = "Not listed: the test loop ({time.loopShare} of the agent's step time). It is how work gets from a failing test to a passing one, so it is not a mistake to fix; look at it if its share grows."

  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    const flow = WorkFlowModel.build(ctx.events, ctx.data.config)
    const rows = OverviewModel.mustFix(ctx.data, ctx.events)
    const notRead = Boolean(ctx.data.health?.dbUnreadable)

    const head = Dom.el('section', { 'data-block-id': 'overview.headline', 'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.headline'] })
    AnswerPage.render(head, OverviewPage.spec(ctx, flow, rows, notRead))
    const page = Dom.el('div', { class: 'tm-ov' }, head,
      Dom.el('div', { class: 'tm-ov-two' }, OverviewTopProblems.render(rows, notRead), OverviewCallField.render(ctx)))
    if (flow.steps.length >= 2) {
      const strip = OverviewFlowStrip.render(flow, ctx)
      page.appendChild(Dom.el('section', { class: 'tm-ov-flow', 'data-block-id': 'overview.flow', 'data-evidence-meaning': V1.meaning.flow },
        Dom.el('div', { class: 'tm-ov-flow-head' },
          Dom.el('h3', { class: 'tm-h2' }, V1.stripTitle),
          Dom.el('p', { class: 'tm-ov-flow-note' }, V1.flowNote)),
        strip))
    }
    host.appendChild(page)
  }

  private static spec(ctx: PageContext, flow: WorkFlowData, rows: MustFixRow[], notRead: boolean): AnswerSpec {
    const composite = ctx.data.score?.composite ?? null
    const usual = ctx.data.usualScore === null ? null : Math.round(ctx.data.usualScore)
    const lead = composite === null ? (notRead ? OverviewWords.NOT_READ : OverviewWords.NO_SCORE) : V1.answer(Math.round(composite), usual)
    return {
      question: V1.question,
      answer: notRead && rows.length === 0 ? lead : `${lead} ${V1.toFix(rows.length)}`,
      numbers: OverviewPage.numbers(ctx, usual),
      more: { id: 'method', title: V1.howTitle, body: () => OverviewPage.how(ctx, flow, rows) },
    }
  }

  /** score, time lost, tokens per finished task, finished of asked: each from the report data, or "not measured" */
  private static numbers(ctx: PageContext, usual: number | null): BigNumber[] {
    const W = V1.numbers
    const score = ctx.data.score
    const composite = score?.composite ?? null
    const heldBy = score && composite !== null ? GradeHold.by(composite, score.grade, score.axes) : null
    const lost = OverviewModel.lostToMistakes(ctx.data, ctx.events)
    const { asked, finished } = OverviewModel.drift(ctx.data, ctx.events)
    // the finished count the page shows beside it, so the two numbers agree
    const output = FactsView.of(ctx).get('tokens.output')?.value ?? 0
    const noTokens = finished === 0 || output === 0
    return [
      {
        value: composite === null ? '' : String(Math.round(composite)),
        missing: composite === null,
        label: W.score(usual, Boolean(score?.earlyEstimate), score?.smallSample && !score.earlyEstimate ? score.counts.inScope : null, heldBy),
        hint: usual === null ? W.scoreHint : `${W.scoreHint} Usual: ${W.usualHint.charAt(0).toLowerCase()}${W.usualHint.slice(1)}`,
        size: 'key',
        ...(score?.grade ? { grade: score.grade } : {}),
      },
      {
        value: lost.ms === null ? '' : Format.duration(lost.ms),
        missing: lost.ms === null,
        label: lost.partial ? W.lostNewest(ctx.data.truncated!.shown) : W.lost,
        hint: W.lostHint,
        tone: 'bad',
      },
      { value: noTokens ? '' : Format.count(Math.round(output / finished)), missing: noTokens, label: W.tokens, hint: W.tokensHint },
      { value: `${Format.count(finished)} of ${Format.count(asked)}`, missing: asked === 0, label: W.tasks, hint: W.tasksHint },
    ]
  }

  /** the side panel: what the numbers rest on, the flow in words, and the page as a file */
  private static how(ctx: PageContext, flow: WorkFlowData, rows: MustFixRow[]): HTMLElement {
    const facts = FactsView.of(ctx)
    const para = (text: string): HTMLElement => Dom.el('p', {}, text)
    const score = ctx.data.score
    const body = Dom.el('div', { class: 'tm-ov-how' },
      FactText.el('p', {}, FactWords.overviewMeta(facts), facts),
      para(`A finished task: ${FactWords.FINISHED_RULE}`))
    if (score && score.composite !== null && ctx.data.usualScore !== null) body.appendChild(para(SCORE_V093_WORDS.usualMeans))
    if (flow.loopBand !== null) body.appendChild(FactText.el('p', {}, OverviewPage.LOOP_NOTE, facts))
    if (rows.length > 0) body.appendChild(FactText.el('a', { class: 'tm-btn-link tm-otp-all', href: ReportRouter.link('problems', 'causes') }, FactWords.allFindings(facts), facts))
    if (flow.steps.length >= 2) {
      body.appendChild(Dom.el('h3', {}, V1.stripTitle))
      body.appendChild(para(V1.stripSub))
      if (flow.agentMs > 0) body.appendChild(para(`${FlowText.shareBase(flow.agentMs)} ${FlowText.shareRest(flow.agentMs, flow.restMs)}`))
      body.appendChild(OverviewFlowStrip.detail(flow, ctx))
    }
    body.appendChild(Dom.el('h3', {}, V1.export))
    body.appendChild(OverviewPage.downloads(ctx, rows))
    return body
  }

  private static downloads(ctx: PageContext, rows: MustFixRow[]): HTMLElement {
    const name = ctx.data.caseName || 'tracemill'
    const button = (label: string, run: () => void): HTMLElement => {
      const b = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, label)
      b.addEventListener('click', run)
      return b
    }
    const copy = button(OverviewWords.COPY_LLM, () => {
      OverviewTopProblems.copy(OverviewPage.markdown(ctx, rows))
      copy.textContent = OverviewWords.COPIED
    })
    return Dom.el('div', { class: 'tm-ov-actions' }, copy,
      button(OverviewWords.DOWNLOAD_MD, () => HeaderMenus.download(`${name}.md`, 'text/markdown', OverviewPage.markdown(ctx, rows))),
      button(OverviewWords.DOWNLOAD_CSV, () => HeaderMenus.download(`${name}.csv`, 'text/csv', EventExport.csv(ctx.events, ctx.data.config, false))),
      button(OverviewWords.DOWNLOAD_XES, () => HeaderMenus.download(`${name}.xes`, 'application/xml', EventExport.xes(ctx.events, ctx.data.config, false, []))))
  }

  /** the page as plain text, with the same figures it shows */
  private static markdown(ctx: PageContext, rows: MustFixRow[]): string {
    const usual = ctx.data.usualScore === null ? null : Math.round(ctx.data.usualScore)
    return `${[
      `# ${ctx.data.caseName || 'Tracemill Report'}`,
      '',
      '## Key numbers',
      ...OverviewPage.numbers(ctx, usual).map((n) => `- ${n.label}: ${n.missing ? 'not measured' : `${n.value}${n.grade ? ` (${n.grade})` : ''}`}`),
      '',
      '## Must fix',
      ...(rows.length ? rows.map((r) => `- ${r.title}: ${r.meta}${r.copy === null ? '' : `. Fix: ${r.copy}`}`) : ['None.']),
    ].join('\n')}\n`
  }
}
