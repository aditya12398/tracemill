import { Dom } from '../../viewer/client/dom'
import { CopyButton } from './mistakes/copy-button'

/** Read-only copy-able command strip (reused by Problems, Settings, and First run pages). */
export class CopyCommandBox {
  static render(command: string, label = 'Copy command'): HTMLElement {
    const code = Dom.el('code', { class: 'tm-cmd-code' }, command)
    return Dom.el('div', { class: 'tm-cmd-box' }, code, CopyButton.render(command, label, { button: 'tm-btn-subtle tm-cmd-copy' }))
  }
}
