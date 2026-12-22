import { Dom } from '../../viewer/client/dom'
import type { ReportData } from '../report-data'
import { CopyCommandBox } from './copy-command-box'
import { HEALTH_BANNER_WORDS } from './words/first-run-words'

export interface HealthBannerOptions {
  showDemo?: boolean
  onDismissDemo?: () => void
}

/** Top-strip health and status banners from Penpot board 16 (demo, importing, logUnreadable, recorderOff, logGap). */
export class HealthBanners {
  static render(host: HTMLElement, data: ReportData, options?: HealthBannerOptions): void {
    const showDemo = options?.showDemo ?? true
    if (data.demo && showDemo) {
      const w = HEALTH_BANNER_WORDS.demo
      const actionItems: HTMLElement[] = [
        Dom.el('span', { class: 'tm-muted' }, w.hint),
        CopyCommandBox.render(w.command),
      ]
      if (options?.onDismissDemo) {
        const dismissBtn = Dom.el('button', {
          type: 'button',
          class: 'tm-btn-link',
          'data-control': 'dismiss-demo-banner',
          'aria-label': 'Dismiss demo notice',
        }, 'Dismiss')
        dismissBtn.addEventListener('click', () => options.onDismissDemo?.())
        actionItems.push(dismissBtn)
      }
      host.appendChild(
        Dom.el(
          'div',
          { class: 'tm-banner info tm-banner-demo', role: 'status', 'data-health-banner': 'demo' },
          Dom.el(
            'div',
            { class: 'tm-banner-text' },
            Dom.el('span', { class: 'tm-dot warn', 'aria-hidden': 'true' }),
            Dom.el('strong', {}, `${w.title} · `),
            w.body,
          ),
          Dom.el('div', { class: 'tm-banner-action' }, ...actionItems),
        ),
      )
    }

    const importing = data.health?.importing
    if (importing) {
      const w = HEALTH_BANNER_WORDS.importing
      const pct = importing.total > 0 ? Math.max(0, Math.min(100, Math.round((importing.done / importing.total) * 100))) : 0
      host.appendChild(
        Dom.el(
          'div',
          { class: 'tm-banner info', role: 'status', 'data-health-banner': 'importing' },
          Dom.el(
            'div',
            { class: 'tm-banner-text' },
            Dom.el('strong', {}, `${w.title} · `),
            w.body(importing.done, importing.total),
          ),
          Dom.el(
            'div',
            { class: 'tm-bar-track', role: 'progressbar', 'aria-valuenow': String(importing.done), 'aria-valuemin': '0', 'aria-valuemax': String(importing.total) },
            Dom.el('div', { class: 'tm-bar-fill', style: `width: ${pct}%` }),
          ),
        ),
      )
    }

    const unreadable = data.health?.logUnreadable
    if (unreadable) {
      const w = HEALTH_BANNER_WORDS.logUnreadable
      host.appendChild(
        Dom.el(
          'div',
          { class: 'tm-banner bad', role: 'alert', 'data-health-banner': 'logUnreadable' },
          Dom.el(
            'div',
            { class: 'tm-banner-text' },
            Dom.el('span', { class: 'tm-dot bad', 'aria-hidden': 'true' }),
            Dom.el('strong', {}, `${w.title} · `),
            w.body(unreadable),
          ),
        ),
      )
    }

    const dbUnreadable = data.health?.dbUnreadable
    if (dbUnreadable) {
      const w = HEALTH_BANNER_WORDS.dbUnreadable
      host.appendChild(
        Dom.el(
          'div',
          { class: 'tm-banner bad', role: 'alert', 'data-health-banner': 'dbUnreadable' },
          Dom.el(
            'div',
            { class: 'tm-banner-text' },
            Dom.el('span', { class: 'tm-dot bad', 'aria-hidden': 'true' }),
            Dom.el('strong', {}, `${w.title} · `),
            w.body(dbUnreadable),
          ),
          CopyCommandBox.render(w.command),
        ),
      )
    }

    if (data.health?.recorderOff) {
      const w = HEALTH_BANNER_WORDS.recorderOff
      host.appendChild(
        Dom.el(
          'div',
          { class: 'tm-banner', role: 'status', 'data-health-banner': 'recorderOff' },
          Dom.el(
            'div',
            { class: 'tm-banner-text' },
            Dom.el('span', { class: 'tm-dot warn', 'aria-hidden': 'true' }),
            Dom.el('strong', {}, `${w.title} · `),
            w.body,
          ),
          CopyCommandBox.render(w.command),
        ),
      )
    }

    const gap = data.health?.logGap
    if (gap) {
      const w = HEALTH_BANNER_WORDS.logGap
      host.appendChild(
        Dom.el(
          'div',
          { class: 'tm-banner', role: 'status', 'data-health-banner': 'logGap' },
          Dom.el(
            'div',
            { class: 'tm-banner-text' },
            Dom.el('span', { class: 'tm-dot', 'aria-hidden': 'true' }),
            Dom.el('strong', {}, `${w.title} · `),
            w.body(gap.from, gap.to),
          ),
        ),
      )
    }
  }
}
