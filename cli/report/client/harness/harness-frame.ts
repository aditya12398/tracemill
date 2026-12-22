import { Dom } from '../../../viewer/client/dom'
import type { PageContext } from '../page-registry'
import { EmptyState } from '../ui/empty-state'
import { HARNESS_WORDS as W } from '../words/harness-words'
import { HarnessSource, type HarnessView } from './harness-source'

/** What every Harness page does first: label sample data, or show the designed empty state with a way to see the sample. */
export class HarnessFrame {
  /** returns the data to draw, or null when the page should stop after the empty state */
  static open(host: HTMLElement, ctx: PageContext): HarnessView | null {
    const view = HarnessSource.of(ctx.data, ctx.route)
    if (view === null) {
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody, hint: W.emptyHint }))
      host.appendChild(Dom.el('p', { class: 'tm-harness-sample-link' },
        Dom.el('a', { href: HarnessSource.sampleLink(ctx.route) }, W.seeSample)))
      return null
    }
    host.appendChild(HarnessFrame.tag(view))
    return view
  }

  /** "Sample data" or "Recorded results", with the model and harness; a kincha dot for sample */
  static tag(view: HarnessView): HTMLElement {
    const kind = view.sample ? W.sampleTag : view.data.source === 'recorded' ? W.recordedTag : W.liveTag
    return Dom.el('p', { class: view.sample ? 'tm-harness-tag sample' : 'tm-harness-tag' },
      Dom.el('span', { class: 'tm-harness-tag-dot', 'aria-hidden': 'true' }),
      `${kind} · ${view.data.harness} with ${view.data.model}`)
  }
}
