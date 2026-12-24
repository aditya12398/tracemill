import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { StepDetailDrawer } from './step-detail-drawer'
import { SidePanel } from './ui/side-panel'
import { NumberRow } from './ui/templates/number-row'
import type { BigNumber } from './ui/templates/template-types'
import { DRAWER_WORDS, FLOW_PAGE_WORDS as W, FLOW_STEP_MEANINGS, FlowText, type FlowStepId } from './words/flow-words'
import { WorkFlowModel, type FlowStepSummary, type WorkFlowData } from './work-flow-model'

/** The picked box: its name, what it means and three numbers; the rest is in the side panel. */
export class FlowPickedStep {
  static render(data: WorkFlowData, step: FlowStepSummary, onClose: () => void): HTMLElement {
    const close = Dom.el('button', { type: 'button', class: 'tm-flow-close', 'data-control': 'close-step-detail', 'aria-label': DRAWER_WORDS.closeLabel }, '×')
    close.addEventListener('click', onClose)
    const more = SidePanel.trigger('step', W.moreStep, () => {
      const body = Dom.el('div', {})
      StepDetailDrawer.render(body, step)
      return { title: step.label, body }
    })
    return Dom.el('div', { class: 'tm-flow-picked', 'data-evidence-meaning': 'flow-picked-step' },
      Dom.el('div', { class: 'tm-flow-picked-head' }, Dom.el('h3', { class: 'tm-h2' }, step.label), close),
      Dom.el('p', { class: 'tm-flow-also' }, FLOW_STEP_MEANINGS[step.id as FlowStepId]),
      NumberRow.render(FlowPickedStep.numbers(data, step)),
      more)
  }

  private static numbers(data: WorkFlowData, step: FlowStepSummary): BigNumber[] {
    const back = data.edges.filter((e) => e.from === step.id && WorkFlowModel.wentBack(e))
    return [
      { value: Format.count(step.count), label: FlowText.timesLabel(step.count), hint: W.countHint },
      { value: Format.duration(step.avgMs), label: W.averageLabel, hint: W.averageHint, missing: step.avgMs <= 0 },
      step.loops > 0
        ? { value: Format.count(step.loops), label: FlowText.backLabel(step.loops, back.length === 1 ? back[0]!.to : null), hint: W.backHint }
        : { value: Format.count(step.failed), label: W.failedLabel, hint: W.failedHint },
    ]
  }
}
