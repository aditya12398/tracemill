import { Dom } from '../../../viewer/client/dom'
import { SIDE_PANEL_WORDS } from '../words/side-panel-words'
import { Motion } from './motion'

interface PanelContent {
  title: string
  body: HTMLElement
}

interface PanelTrigger {
  button: HTMLElement
  build: () => PanelContent
}

type Focusable = { focus?: (options?: { preventScroll: boolean }) => void }

/** The one panel on the right that holds a page's detail. `more=<id>` in the hash says which one is open. */
export class SidePanel {
  private static host: HTMLElement | null = null
  private static readonly triggers = new Map<string, PanelTrigger>()
  private static openId: string | null = null
  private static opener: Element | null = null

  /** Called by the shell before it draws a page: the panel lives in `host`, and the page registers its triggers anew. */
  static attach(host: HTMLElement | null): void {
    SidePanel.host = host
    SidePanel.triggers.clear()
    SidePanel.openId = null
    SidePanel.opener = null
  }

  /** Makes the panel agree with the `more=` value of the hash. */
  static sync(more: string | undefined): void {
    if (more !== undefined && SidePanel.triggers.has(more)) {
      if (SidePanel.openId !== more) SidePanel.show(more, false)
      return
    }
    SidePanel.hide()
  }

  static trigger(id: string, label: string = SIDE_PANEL_WORDS.more, build: () => PanelContent): HTMLElement {
    const button = Dom.el('button', { type: 'button', class: 'tm-panel-more', 'data-more': id, 'aria-haspopup': 'dialog' }, label)
    button.addEventListener('click', () => {
      SidePanel.record(id)
      SidePanel.show(id, true)
    })
    SidePanel.triggers.set(id, { button, build })
    return button
  }

  static open(id: string, title: string, body: HTMLElement): void {
    SidePanel.draw(id, { title, body }, true)
  }

  static close(): void {
    if (!SidePanel.isOpen()) return
    SidePanel.hide()
    SidePanel.forget()
  }

  static isOpen(): boolean {
    return SidePanel.openId !== null
  }

  /** The hash without its `more=` value: the page under the panel. */
  static baseHash(hash: string): string {
    const at = hash.indexOf('?')
    if (at < 0) return hash
    const kept = hash.slice(at + 1).split('&').filter((pair) => pair !== '' && pair !== 'more' && !pair.startsWith('more='))
    return kept.length ? `${hash.slice(0, at)}?${kept.join('&')}` : hash.slice(0, at)
  }

  private static show(id: string, animate: boolean): void {
    const found = SidePanel.triggers.get(id)
    if (found) SidePanel.draw(id, found.build(), animate)
  }

  private static draw(id: string, content: PanelContent, animate: boolean): void {
    const host = SidePanel.host
    if (!host) return
    SidePanel.opener = SidePanel.triggers.get(id)?.button ?? (SidePanel.isOpen() ? SidePanel.opener : document.activeElement)
    SidePanel.openId = id
    Dom.clear(host)

    const scrim = Dom.el('div', { class: 'tm-side-panel-scrim', 'aria-hidden': 'true' })
    scrim.addEventListener('click', () => SidePanel.close())
    const closeButton = Dom.el('button', {
      type: 'button',
      class: 'tm-side-panel-close',
      'data-control': 'close-side-panel',
      'aria-label': SIDE_PANEL_WORDS.closeLabel,
    }, SIDE_PANEL_WORDS.close)
    closeButton.addEventListener('click', () => SidePanel.close())

    host.appendChild(scrim)
    host.appendChild(Dom.el('aside', {
      class: animate && !Motion.reduced() ? 'tm-side-panel tm-side-panel-in' : 'tm-side-panel',
      role: 'dialog',
      'aria-modal': 'false',
      'aria-label': content.title,
    },
    Dom.el('div', { class: 'tm-side-panel-head' }, Dom.el('h2', { class: 'tm-side-panel-title' }, content.title), closeButton),
    Dom.el('div', { class: 'tm-side-panel-body' }, content.body)))
    SidePanel.focus(closeButton)
  }

  private static hide(): void {
    if (!SidePanel.isOpen()) return
    SidePanel.openId = null
    if (SidePanel.host) Dom.clear(SidePanel.host)
    SidePanel.focus(SidePanel.opener)
    SidePanel.opener = null
  }

  private static focus(element: Element | null): void {
    ;(element as Focusable | null)?.focus?.({ preventScroll: true })
  }

  private static record(id: string): void {
    if (typeof location === 'undefined') return
    const current = location.hash || '#overview'
    const base = SidePanel.baseHash(current)
    const next = `${base}${base.includes('?') ? '&' : '?'}more=${encodeURIComponent(id)}`
    // swapping one panel for another keeps the single entry that the first one added
    if (typeof history === 'undefined') location.hash = next
    else if (current !== base) history.replaceState(history.state, '', next)
    // marked, so that closing knows it may step back over this entry
    else history.pushState({ tmPanel: true }, '', next)
  }

  private static forget(): void {
    if (typeof location === 'undefined') return
    const current = location.hash
    const base = SidePanel.baseHash(current)
    if (current === base) return
    if (typeof history === 'undefined') location.hash = base
    else if ((history.state as { tmPanel?: boolean } | null)?.tmPanel) history.back()
    else history.replaceState(null, '', base)
  }
}
