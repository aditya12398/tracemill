import { Dom } from '../../../viewer/client/dom'

export interface EmptyStateInput {
  /** for example "Too early to call." */
  title: string
  /** what will fill the page and what gets the user there, with real counts */
  body: string
  /** optional muted hint, for example a command or a filter to try */
  hint?: string
}

/** Designed empty or early state: never a grid of zeros. Sits where the answer headline will go. */
export class EmptyState {
  static render(input: EmptyStateInput): HTMLElement {
    const box = Dom.el('div', { class: 'tm-empty-state', role: 'status' },
      Dom.el('p', { class: 'tm-empty-title' }, Dom.el('span', { class: 'tm-empty-dot', 'aria-hidden': 'true' }), input.title),
      Dom.el('p', { class: 'tm-empty-body' }, input.body))
    if (input.hint) box.appendChild(Dom.el('p', { class: 'tm-empty-hint' }, input.hint))
    return box
  }
}
