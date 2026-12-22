import { Dom } from '../../../viewer/client/dom'

export interface AnswerHeaderInput {
  /** the page's question, plain words, ends with "?" */
  question: string
  /** one-sentence answer built from real numbers */
  headline: string
  /** optional muted line under the headline: what the numbers are based on */
  sub?: string
}

/** Every v0.9.3 page opens with its question, then a one-sentence answer. */
export class AnswerHeader {
  static render(input: AnswerHeaderInput): HTMLElement {
    const box = Dom.el('header', { class: 'tm-answer' },
      Dom.el('p', { class: 'tm-answer-q' }, input.question),
      Dom.el('h2', { class: 'tm-answer-h' }, input.headline))
    if (input.sub) box.appendChild(Dom.el('p', { class: 'tm-answer-sub' }, input.sub))
    return box
  }
}
