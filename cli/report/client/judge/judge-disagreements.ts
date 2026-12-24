import { Dom } from '../../../viewer/client/dom'
import type { TaskSettling } from '../../task-settling'
import { ReportRouter } from '../report-router'
import { JUDGE_PAGE_WORDS } from '../words/judge-page-words'
import { PAGE_WORDS } from '../words/page-words'

const W = JUDGE_PAGE_WORDS.disagreements

/** The side panel's list of tasks on which the judge says something else than the mark or the logs. */
export class JudgeDisagreements {
  static body(tasks: TaskSettling | null): HTMLElement {
    const body = Dom.el('div', { class: 'tm-judge-panel' }, Dom.el('p', {}, W.intro))
    if (!tasks || tasks.disagreements.length === 0) {
      body.appendChild(Dom.el('p', {}, !tasks ? PAGE_WORDS.notMeasured : tasks.judged === 0 ? W.noAnswers : W.none))
      return body
    }
    for (const d of tasks.disagreements) {
      body.appendChild(Dom.el('section', {},
        Dom.el('h3', { class: 'tm-wrap' }, d.request || d.taskId),
        Dom.el('p', {}, W.line(W.by[d.decidedBy], W.said[d.decided], W.said[d.judge])),
        Dom.el('p', { class: 'tm-judge-links' },
          Dom.el('a', { href: ReportRouter.link('work', 'tasks', undefined, { task: d.taskId }) }, W.task),
          ...(d.evidenceStepId === null ? [] : [Dom.el('a', { href: ReportRouter.link('work', 'event', d.evidenceStepId) }, W.step)]))))
    }
    return body
  }
}
