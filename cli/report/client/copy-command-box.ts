import { Dom } from '../../viewer/client/dom'

/** Read-only copy-able command strip (reused by Problems, Settings, and First run pages). */
export class CopyCommandBox {
  static render(command: string, label = 'Copy command'): HTMLElement {
    const code = Dom.el('code', { class: 'tm-cmd-code' }, command)
    const btn = Dom.el('button', { type: 'button', class: 'tm-btn-subtle tm-cmd-copy' }, label)
    btn.addEventListener('click', () => {
      try {
        void navigator?.clipboard?.writeText(command)
      } catch {
        /* ignore unavailable clipboard */
      }
      btn.textContent = 'Copied'
    })
    return Dom.el('div', { class: 'tm-cmd-box' }, code, btn)
  }
}
