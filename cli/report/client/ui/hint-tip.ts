import { Dom } from '../../../viewer/client/dom'

let seq = 0

/** The one-line "how this is made" on a figure: shown on hover, keyboard focus and tap. An element of its own also takes the class `tm-hinted`. */
export class HintTip {
  static attach<T extends HTMLElement>(target: T, text: string): T {
    const id = `tm-hint-${++seq}`
    const tip = Dom.el('span', { id, class: 'tm-hint', role: 'tooltip', hidden: '' }, text)
    target.setAttribute('tabindex', '0')
    target.setAttribute('aria-describedby', id)
    target.appendChild(tip)
    const show = (): void => { tip.removeAttribute('hidden') }
    const hide = (): void => { tip.setAttribute('hidden', '') }
    target.addEventListener('mouseenter', show)
    target.addEventListener('mouseleave', hide)
    target.addEventListener('focus', show)
    target.addEventListener('blur', hide)
    // a tap does not focus in every browser
    target.addEventListener('click', show)
    target.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent | undefined)?.key === 'Escape') hide()
    })
    return target
  }
}
