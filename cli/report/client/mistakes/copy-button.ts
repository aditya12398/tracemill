import { Dom } from '../../../viewer/client/dom'
import { TROUBLESHOOT_WORDS as W } from '../words/troubleshoot-words'

type Clipboard = { writeText?: (text: string) => Promise<void> | undefined }
type Selectable = { focus?: () => void; select?: () => void }

/** The filled button the board shows. It says "Copied" only once the copy worked; otherwise it shows the command, selected, to copy by hand. */
export class CopyButton {
  static render(command: string, label: string): HTMLElement {
    const button = Dom.el('button', { type: 'button', class: 'tm-btn-primary tm-mistake-copy', 'data-command': command, title: command }, label)
    const slot = Dom.el('div', { class: 'tm-mistake-copy-slot' })
    const failed = (): void => {
      button.textContent = label
      Dom.clear(slot)
      const field = Dom.el('input', { class: 'tm-mistake-copy-field', type: 'text', readonly: '', value: command, 'aria-label': W.copyFrom })
      ;(field as unknown as { value: string }).value = command
      slot.appendChild(Dom.el('p', { class: 'tm-mistake-note' }, W.copyFrom))
      slot.appendChild(field)
      const input = field as unknown as Selectable
      input.focus?.()
      input.select?.()
    }
    button.addEventListener('click', () => {
      const clipboard = (typeof navigator === 'undefined' ? undefined : (navigator as { clipboard?: Clipboard }).clipboard)
      let done: Promise<void> | undefined
      try {
        done = clipboard?.writeText?.(command)
      } catch {
        done = undefined
      }
      if (done === undefined || typeof done.then !== 'function') {
        failed()
        return
      }
      done.then(() => {
        Dom.clear(slot)
        button.textContent = W.copied
      }, failed)
    })
    return Dom.el('div', { class: 'tm-mistake-copy-wrap' }, button, slot)
  }
}
