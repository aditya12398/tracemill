import { Dom } from '../../../viewer/client/dom'
import { HARNESS_FIXES_WORDS as W } from '../words/harness-fixes-words'
import type { HarnessFix, HarnessStoryStage } from './harness-data'

const ORDER: HarnessStoryStage[] = ['seen', 'understood', 'built', 'proven', 'enforced', 'rejected', 'removed']
const ALWAYS: HarnessStoryStage[] = ['seen', 'understood', 'built', 'proven', 'enforced']
const TONE: Record<HarnessStoryStage, string> = { seen: 'bad', understood: 'accent', built: 'accent', proven: 'good', enforced: 'good', rejected: 'hollow-bad', removed: 'hollow-bad' }

/** One stage of a dot timeline; a stage with no tone was not reached and is drawn muted. */
export interface TimelineRow {
  name: string
  tone: string | null
  /** the short mono line under the name: a round, a date, "not yet" */
  when?: string
  note?: string
}

/** The vertical story of one fix: what was seen, understood, built, proven. Stages not reached are shown muted. */
export class FixStory {
  static render(fix: HarnessFix): HTMLElement {
    return FixStory.timeline(ORDER.filter((s) => ALWAYS.includes(s) || fix.story.some((e) => e.stage === s)).map((stage) => {
      const entry = [...fix.story].reverse().find((e) => e.stage === stage)
      return entry ? { name: W.stages[stage], tone: TONE[stage], when: W.round(entry.round), note: entry.note } : { name: W.stages[stage], tone: null }
    }), W.storyTitle)
  }

  /** The same dot timeline for any story, such as a mistake's from seen to kept. */
  static timeline(rows: TimelineRow[], label: string): HTMLElement {
    return Dom.el('ol', { class: 'tm-fixstory', 'aria-label': label }, ...rows.map((row) => {
      const dot = Dom.el('span', { class: `tm-fixstory-dot ${row.tone ?? 'pending'}`, 'aria-hidden': 'true' })
      const body = Dom.el('span', { class: 'tm-fixstory-body' }, Dom.el('span', { class: 'tm-fixstory-name' }, row.name))
      if (row.when !== undefined) body.appendChild(Dom.el('span', { class: 'tm-fixstory-round' }, row.when))
      if (row.note !== undefined) body.appendChild(Dom.el('span', { class: 'tm-fixstory-note' }, row.note))
      return Dom.el('li', { class: row.tone === null ? 'tm-fixstory-row pending' : 'tm-fixstory-row' }, dot, body)
    }))
  }
}
