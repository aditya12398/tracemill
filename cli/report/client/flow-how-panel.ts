import { Dom } from '../../viewer/client/dom'
import type { Fact, FactId } from '../facts/fact'
import { FactText } from './fact-text'
import { DRAWER_WORDS, FLOW_PAGE_WORDS as W, FLOW_WORDS, FlowText } from './words/flow-words'
import type { WorkFlowData } from './work-flow-model'

/** "How to read this": every note about the diagram and how its figures are counted. */
export class FlowHowPanel {
  static body(data: WorkFlowData, facts: ReadonlyMap<FactId, Fact>, onOpenFull: () => void): HTMLElement {
    const section = (title: string, ...children: HTMLElement[]): HTMLElement[] => [Dom.el('h3', {}, title), ...children]
    const p = (...children: Array<Node | string>): HTMLElement => Dom.el('p', {}, ...children)
    const counted = (title: string, filter: string): HTMLElement[] => {
      const more = data.callouts.find((c) => c.href.includes(`filter=${filter}`))?.finding?.more
      return more ? section(title, p(...FactText.nodes(more, facts))) : []
    }
    const dot = (colour: string, label: string): HTMLElement =>
      Dom.el('span', { class: 'tm-flow-colour' }, Dom.el('span', { class: 'tm-flow-dot', style: `background: ${colour};`, 'aria-hidden': 'true' }), label)
    const openFull = Dom.el('button', { type: 'button', class: 'tm-panel-more', 'data-control': 'open-full-state-graph' }, FLOW_WORDS.openFullLink)
    openFull.addEventListener('click', onOpenFull)

    return Dom.el('div', {},
      ...section(W.directionTitle, p(FLOW_WORDS.directionHint)),
      ...section(W.pickTitle, p(FLOW_WORDS.pickBoxHint), p(DRAWER_WORDS.footerHint)),
      ...section(W.countsTitle, p(FlowText.legendSteps(data.other ?? 0, data.otherFailed ?? 0, data.calls ?? null))),
      ...(data.agentMs > 0 ? section(W.sharesTitle, p(`${FlowText.shareBase(data.agentMs)} ${FlowText.shareRest(data.agentMs, data.restMs)}`)) : []),
      ...section(W.coloursTitle,
        p(FLOW_WORDS.legendEdges),
        p(FLOW_WORDS.legendBar, dot('var(--node-stroke)', FLOW_WORDS.levels.low), dot('var(--bad)', FLOW_WORDS.levels.high))),
      ...counted(W.loopShareTitle, 'loop'),
      ...counted(W.failuresTitle, 'failed'),
      Dom.el('div', { 'data-evidence-meaning': 'full-state-graph-info' },
        ...section(FLOW_WORDS.aboutFullTitle, p(FLOW_WORDS.aboutFullBody), openFull)))
  }
}
