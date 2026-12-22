import { Dom } from '../../../viewer/client/dom'

/** Each page ends with the next question as a link, for example "Where does it happen? Files ›". */
export class NextLink {
  static render(question: string, label: string, href: string): HTMLElement {
    return Dom.el('p', { class: 'tm-next' },
      Dom.el('span', { class: 'tm-next-q' }, question),
      Dom.el('a', { class: 'tm-next-a', href }, `${label} ›`))
  }

  static row(...links: HTMLElement[]): HTMLElement {
    return Dom.el('nav', { class: 'tm-next-row', 'aria-label': 'Next questions' }, ...links)
  }
}
