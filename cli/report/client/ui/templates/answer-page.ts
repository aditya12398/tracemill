import { AnswerHead } from './answer-head'
import type { AnswerSpec } from './template-types'

/** T1: one answer, up to four numbers, one picture, what next. */
export class AnswerPage {
  static render(host: HTMLElement, spec: AnswerSpec): void {
    for (const part of AnswerHead.render(spec)) host.appendChild(part)
    const next = AnswerHead.next(spec)
    if (next) host.appendChild(next)
  }
}
