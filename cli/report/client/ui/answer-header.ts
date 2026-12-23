import { Dom } from '../../../viewer/client/dom'

export interface AnswerHeaderInput {
  /** the page's question, plain words, ends with "?" */
  question: string
  /** one-sentence answer built from real numbers: text, or nodes holding fact figures */
  headline: string | Node[]
  /** optional muted line under the headline: what the numbers are based on */
  sub?: string | Node[]
}

/** Every v0.9.3 page opens with its question, then a one-sentence answer. */
export class AnswerHeader {
  static render(input: AnswerHeaderInput): HTMLElement {
    const box = Dom.el('header', { class: 'tm-answer' },
      Dom.el('p', { class: 'tm-answer-q' }, input.question),
      Dom.el('h2', { class: 'tm-answer-h' }, ...(typeof input.headline === 'string' ? [input.headline] : input.headline)))
    if (input.sub) box.appendChild(Dom.el('p', { class: 'tm-answer-sub' }, ...(typeof input.sub === 'string' ? [input.sub] : input.sub)))
    return box
  }
}
