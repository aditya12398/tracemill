import { Dom } from '../../viewer/client/dom'

let seq = 0

/** Accessible hover/focus popover note (board 04 Early estimate, board 22 judge tested result). */
export class HoverNote {
  static trigger(label: string, body: string, title?: string): HTMLElement {
    const id = `tm-tip-${++seq}`
    const btn = Dom.el('button', {
      type: 'button',
      class: 'tm-hover-trigger',
      'aria-describedby': id,
    }, label)
    const tipKids: (Node | string)[] = title
      ? [Dom.el('strong', { class: 'tm-hover-title' }, title), Dom.el('span', { class: 'tm-hover-body' }, body)]
      : [body]
    const tip = Dom.el('span', {
      id,
      class: 'tm-hover-tip',
      role: 'tooltip',
      hidden: '',
    }, ...tipKids)
    const show = (): void => { tip.removeAttribute('hidden') }
    const hide = (): void => { tip.setAttribute('hidden', '') }
    btn.addEventListener('mouseenter', show)
    btn.addEventListener('mouseleave', hide)
    btn.addEventListener('focus', show)
    btn.addEventListener('blur', hide)
    btn.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent | undefined)?.key === 'Escape') hide()
    })
    return Dom.el('span', { class: 'tm-hover-wrap' }, btn, tip)
  }
}
