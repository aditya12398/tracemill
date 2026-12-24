import { Dom } from '../../viewer/client/dom'
import type { Fact, FactId } from '../facts/fact'
import { FactText } from './fact-text'
import type { FlowCallout } from './work-flow-model'

/** The findings of Work → Flow: a big number with its base in words, and its link. */
export class FlowFindings {
  static render(callouts: FlowCallout[], facts: ReadonlyMap<FactId, Fact>): HTMLElement[] {
    return callouts.map((c) => {
      const found = c.finding
      const link = Dom.el('a', { class: 'tm-flow-link', href: c.href }, c.linkLabel)
      const parts = found
        ? [
          Dom.el('div', { class: 'tm-flow-figure' },
            FactText.el('span', { class: 'tm-num' }, found.figure, facts),
            Dom.el('div', {},
              Dom.el('strong', {}, found.base),
              ...(found.also ? [FactText.el('p', { class: 'tm-flow-also' }, found.also, facts)] : []))),
          ...(found.note ? [Dom.el('p', {}, found.note)] : []),
          link,
        ]
        : [Dom.el('strong', {}, c.title), Dom.el('p', {}, c.detail), link]
      return Dom.el('div', { class: 'tm-flow-finding', 'data-evidence-meaning': 'flow-callout' }, ...parts)
    })
  }
}
