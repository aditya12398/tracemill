import { CompareView } from './compare-view'
import { Dom } from './dom'
import type { ViewerData } from './graph-view'
import { ProblemTypeView } from './problem-type-view'
import type { CompareMode, ViewState } from './state'

const MODES: [CompareMode, string][] = [['type', 'By problem type'], ['stage', 'By stage']]

/** the Compare tab: a switch between the problem-type view and the run-by-run stage screen */
export class CompareTab {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const body = Dom.el('div', {})
    const switches = MODES.map(([mode, text]) => {
      const el = Dom.el('button', { class: mode === this.state.compareMode ? 'compare-mode active' : 'compare-mode', 'data-control': 'mode', value: mode }, text)
      el.addEventListener('click', () => {
        this.state.set({ compareMode: mode })
        this.render(into)
      })
      return el
    })
    into.appendChild(Dom.el('div', { class: 'compare-modes' }, ...switches))
    into.appendChild(body)
    if (this.state.compareMode === 'stage') new CompareView(this.state, this.data).render(body)
    else new ProblemTypeView(this.state, this.data).render(body)
  }
}
