import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { HarnessName } from '../harness-name'
import { ModelName } from '../model-name'
import { ReportRouter } from '../report-router'
import { AnswerHeader } from '../ui/answer-header'
import { HARNESS_WORDS as W } from '../words/harness-words'
import type { HarnessData } from './harness-data'
import { HarnessSample } from './harness-sample'
import { HarnessSource, type HarnessView } from './harness-source'

/** What a page says before there is anything real to show, and how it knows there is. */
export interface SoonPage {
  question: string
  body: string
  has: (data: HarnessData) => boolean
}

/** What every Harness page does first: say "coming soon", or label sample data and hand over what to draw. */
export class HarnessFrame {
  /** returns the data to draw, or null when the page should stop after "coming soon" */
  static open(host: HTMLElement, ctx: PageContext, page: SoonPage): HarnessView | null {
    let view = HarnessSource.of(ctx.data, ctx.route)
    if (view !== null && !page.has(view.data)) {
      view = ctx.route.query?.sample === '1' ? { data: HarnessSample.data(), sample: true, example: true } : null
    }
    if (view === null) {
      host.appendChild(Dom.el('div', { class: 'tm-soon' },
        AnswerHeader.render({ question: page.question, headline: W.comingSoon, sub: page.body }),
        Dom.el('p', { class: 'tm-harness-sample-link' }, Dom.el('a', { href: HarnessSource.sampleLink(ctx.route) }, W.seeSample))))
      return null
    }
    host.appendChild(view.sample ? HarnessFrame.sampleLine(ctx) : HarnessFrame.tag(view, ctx.data.demo === true))
    return view
  }

  /** the one line over every made-up number */
  private static sampleLine(ctx: PageContext): HTMLElement {
    const line = Dom.el('div', { class: 'tm-sample-line' },
      Dom.el('p', { class: 'tm-harness-tag sample' }, Dom.el('span', { class: 'tm-harness-tag-dot', 'aria-hidden': 'true' }), W.sampleLine))
    // a report whose own record is a sample has no other page to go back to
    if (ctx.route.query?.sample !== '1') return line
    // the full-screen view has no header to leave by, so it goes back to Growth
    const section = ctx.route.section === 'stage' ? 'growth' : ctx.route.section
    line.appendChild(Dom.el('a', { class: 'tm-sample-back', href: ReportRouter.link(ctx.route.tab, section) }, W.backToSoon))
    return line
  }

  /** "Sample data", "Seen in your logs" (or, in the demo report, "Sample project"), with the model and harness; a kincha dot for sample */
  static tag(view: HarnessView, demo = false): HTMLElement {
    const kind = view.sample ? W.sampleTag : view.data.source === 'recorded' ? (demo ? W.demoTag : W.recordedTag) : W.liveTag
    return Dom.el('p', { class: view.sample ? 'tm-harness-tag sample' : 'tm-harness-tag' },
      Dom.el('span', { class: 'tm-harness-tag-dot', 'aria-hidden': 'true' }),
      `${kind} · ${HarnessName.of(view.data.harness)} with ${ModelName.inText(view.data.model)}`)
  }
}
