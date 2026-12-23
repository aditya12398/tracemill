import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { CliCommand } from '../cli-command'
import { HarnessName } from '../harness-name'
import { ModelName } from '../model-name'
import { EmptyState } from '../ui/empty-state'
import { HARNESS_WORDS as W } from '../words/harness-words'
import { HarnessSource, type HarnessView } from './harness-source'

/** What every Harness page does first: label sample data, or show the designed empty state with a way to see the sample. */
export class HarnessFrame {
  /** returns the data to draw, or null when the page should stop after the empty state */
  static open(host: HTMLElement, ctx: PageContext): HarnessView | null {
    const view = HarnessSource.of(ctx.data, ctx.route)
    if (view === null) {
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody, hint: W.emptyHint(CliCommand.project('gaps', ctx.data.caseName)) }))
      host.appendChild(HarnessFrame.sampleLink(ctx))
      return null
    }
    host.appendChild(HarnessFrame.tag(view, ctx.data.demo === true))
    // Gaps is built, and the full-screen view has room for the tag only
    if (view.example && ctx.route.section !== 'gaps' && ctx.route.section !== 'stage') host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, W.soon))
    return view
  }

  /** the way from an empty page to the same page with the labelled example */
  static sampleLink(ctx: PageContext): HTMLElement {
    return Dom.el('p', { class: 'tm-harness-sample-link' }, Dom.el('a', { href: HarnessSource.sampleLink(ctx.route) }, W.seeSample))
  }

  /** "Sample data", "Seen in your logs" (or, in the demo report, "Sample project"), with the model and harness; a kincha dot for sample */
  static tag(view: HarnessView, demo = false): HTMLElement {
    const kind = view.sample ? W.sampleTag : view.data.source === 'recorded' ? (demo ? W.demoTag : W.recordedTag) : W.liveTag
    return Dom.el('p', { class: view.sample ? 'tm-harness-tag sample' : 'tm-harness-tag' },
      Dom.el('span', { class: 'tm-harness-tag-dot', 'aria-hidden': 'true' }),
      `${kind} · ${HarnessName.of(view.data.harness)} with ${ModelName.inText(view.data.model)}`)
  }
}
