import { Dom } from '../../../viewer/client/dom'
import { HARNESS_FIXES_WORDS as W } from '../words/harness-fixes-words'
import type { HarnessFix, HarnessStoryStage } from './harness-data'

const ORDER: HarnessStoryStage[] = ['seen', 'understood', 'built', 'proven', 'enforced', 'rejected', 'removed']
const ALWAYS: HarnessStoryStage[] = ['seen', 'understood', 'built', 'proven', 'enforced']
const TONE: Record<HarnessStoryStage, string> = { seen: 'bad', understood: 'accent', built: 'accent', proven: 'good', enforced: 'good', rejected: 'hollow-bad', removed: 'hollow-bad' }

/** The vertical story of one fix: what was seen, understood, built, proven. Stages not reached are shown muted. */
export class FixStory {
  static render(fix: HarnessFix): HTMLElement {
    const rows = ORDER.filter((s) => ALWAYS.includes(s) || fix.story.some((e) => e.stage === s)).map((stage) => {
      const entry = [...fix.story].reverse().find((e) => e.stage === stage)
      const dot = Dom.el('span', { class: `tm-fixstory-dot ${entry ? TONE[stage] : 'pending'}`, 'aria-hidden': 'true' })
      const name = Dom.el('span', { class: 'tm-fixstory-name' }, W.stages[stage])
      if (!entry) return Dom.el('li', { class: 'tm-fixstory-row pending' }, dot, Dom.el('span', { class: 'tm-fixstory-body' }, name))
      return Dom.el('li', { class: 'tm-fixstory-row' }, dot,
        Dom.el('span', { class: 'tm-fixstory-body' }, name,
          Dom.el('span', { class: 'tm-fixstory-round' }, W.round(entry.round)),
          Dom.el('span', { class: 'tm-fixstory-note' }, entry.note)))
    })
    return Dom.el('ol', { class: 'tm-fixstory', 'aria-label': W.storyTitle }, ...rows)
  }
}
