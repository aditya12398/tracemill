import { Dom } from '../../../viewer/client/dom'
import { TROUBLESHOOT_WORDS as W } from '../words/troubleshoot-words'

type Clipboard = { writeText?: (text: string) => Promise<void> | undefined }
type Selectable = { focus?: () => void; select?: () => void }

export interface CopyLook {
  /** the button's classes; the filled button of the board when left out */
  button?: string
  copied?: string
}

const FILLED = 'tm-btn-primary tm-mistake-copy'
const COPIED_MS = 2000

/** The one copy button of the report. It says "Copied" only once the copy worked; otherwise it shows the text, selected, to copy by hand. */
export class CopyButton {
  /** `text` as a function: long text, made when it is asked for */
  static render(text: string | (() => string), label: string, look: CopyLook = {}): HTMLElement {
    const known: Record<string, string> = typeof text === 'string' ? { 'data-command': text, title: text } : {}
    const button = Dom.el('button', { type: 'button', class: look.button ?? FILLED, ...known }, label)
    const slot = Dom.el('div', { class: 'tm-mistake-copy-slot' })
    const failed = (value: string): void => {
      button.textContent = label
      const field = CopyButton.byHand(slot, value)
      if (CopyButton.command(field)) done()
    }
    const done = (): void => {
      Dom.clear(slot)
      button.textContent = look.copied ?? W.copied
      const timer: unknown = setTimeout(() => { button.textContent = label }, COPIED_MS)
      if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') timer.unref()
    }
    button.addEventListener('click', () => {
      const value = typeof text === 'string' ? text : text()
      const written = CopyButton.write(value)
      if (written === undefined) failed(value)
      else written.then(done, () => failed(value))
    })
    return Dom.el('div', { class: look.button === undefined ? 'tm-mistake-copy-wrap' : 'tm-copy-wrap' }, button, slot)
  }

  private static write(value: string): Promise<void> | undefined {
    const clipboard = typeof navigator === 'undefined' ? undefined : (navigator as { clipboard?: Clipboard }).clipboard
    try {
      const written = clipboard?.writeText?.(value)
      return typeof written?.then === 'function' ? written : undefined
    } catch {
      return undefined
    }
  }

  /** the text in a field, selected */
  private static byHand(slot: HTMLElement, value: string): HTMLElement {
    Dom.clear(slot)
    const lines = value.includes('\n')
    const field = Dom.el(lines ? 'textarea' : 'input', { class: 'tm-mistake-copy-field', ...(lines ? { rows: '4' } : { type: 'text', value }), readonly: '', 'aria-label': W.copyFrom })
    ;(field as unknown as { value: string }).value = value
    slot.appendChild(Dom.el('p', { class: 'tm-mistake-note' }, W.copyFrom))
    slot.appendChild(field)
    const input = field as unknown as Selectable
    input.focus?.()
    input.select?.()
    return field
  }

  /** the older way to copy what is selected, for a page that is refused the clipboard; true only when the browser says it worked */
  private static command(field: HTMLElement): boolean {
    if (typeof document === 'undefined' || typeof document.execCommand !== 'function' || !field.isConnected) return false
    try {
      return document.execCommand('copy')
    } catch {
      return false
    }
  }
}
