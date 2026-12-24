import { Dom } from '../../../viewer/client/dom'
import { CopyButton } from '../mistakes/copy-button'
import { JUDGE_PAGE_WORDS } from '../words/judge-page-words'

/** A command with a plain copy link at its right end; no box around it. */
export class JudgeCommandLine {
  static render(command: string, label?: string): HTMLElement {
    return Dom.el('div', { class: 'tm-judge-cmd' },
      ...(label === undefined ? [] : [Dom.el('span', { class: 'tm-judge-cmd-label' }, label)]),
      Dom.el('code', {}, command),
      CopyButton.render(command, JUDGE_PAGE_WORDS.choose.copy, { button: 'tm-btn-link tm-judge-copy' }))
  }
}
