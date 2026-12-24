import { Dom } from '../../../viewer/client/dom'

/** One stage of a dot timeline; a stage with no tone was not reached and is drawn muted. */
export interface TimelineRow {
  name: string
  tone: string | null
  /** the short mono line under the name: a round, a date, "not yet" */
  when?: string
  note?: string
}

/** A vertical dot timeline, such as a mistake's story from seen to kept. Stages not reached are shown muted. */
export class FixStory {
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
