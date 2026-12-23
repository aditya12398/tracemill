import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { CliCommand } from './cli-command'
import { CopyCommandBox } from './copy-command-box'
import type { PageContext } from './page-registry'
import { SETTINGS_WORDS, type ThresholdRowMeta } from './words/settings-words'

const W = SETTINGS_WORDS.thresholds

/** Read-only Settings page: Thresholds (Penpot board 23). */
export class SettingsThresholdsPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const crumb = Dom.el('a', { class: 'tm-btn-link', href: '#overview' }, SETTINGS_WORDS.breadcrumbRoot)
    crumb.addEventListener('click', (e: Event) => {
      e?.preventDefault?.()
      ctx.state.set({ openMenu: 'settings' })
      ctx.rerender()
    })

    const commandSlot = Dom.el('div', { 'data-command-slot': 'thresholds' },
      CopyCommandBox.render(CliCommand.of('config thresholds.loopCount 4')))

    const showCommand = (cmd: string): void => {
      Dom.clear(commandSlot)
      commandSlot.appendChild(CopyCommandBox.render(cmd))
    }

    const thead = Dom.el('thead', {},
      Dom.el('tr', {}, ...W.columns.map((col) => Dom.el('th', { scope: 'col' }, col))))

    const tbody = Dom.el('tbody', {}, ...W.rows.map((meta) => {
      const current = ctx.data.config.thresholds[meta.key]
      const fallback = DEFAULT_CONFIG.thresholds[meta.key]
      const resetBtn = Dom.el('button', {
        type: 'button',
        class: 'tm-btn-link',
        'data-reset': meta.key,
      }, W.resetLabel)
      resetBtn.addEventListener('click', () => {
        showCommand(CliCommand.of(`config thresholds.${meta.key} ${fallback}`))
      })

      return Dom.el('tr', { 'data-threshold-key': meta.key },
        Dom.el('td', {},
          Dom.el('div', {}, Dom.el('strong', {}, meta.label)),
          Dom.el('div', { class: 'tm-muted' }, meta.description)),
        Dom.el('td', {}, Dom.el('span', { class: 'tm-mono', 'data-threshold-value': meta.key }, SettingsThresholdsPage.formatValue(meta, current))),
        Dom.el('td', { class: 'tm-muted' }, SettingsThresholdsPage.formatValue(meta, fallback)),
        Dom.el('td', {}, resetBtn))
    }))

    host.appendChild(Dom.el('section', {},
      Dom.el('nav', { 'aria-label': 'Breadcrumb' }, crumb),
      Dom.el('h2', { class: 'tm-page-h' }, W.heading),
      Dom.el('p', { class: 'tm-page-sub' }, W.subtitle),
      Dom.el('table', { class: 'tm-table' }, thead, tbody),
      Dom.el('hr', { class: 'tm-divider' }),
      Dom.el('section', {},
        Dom.el('h3', {}, W.howSavedHeading),
        Dom.el('p', { class: 'tm-muted' }, W.howSavedBody),
        commandSlot)))
  }

  private static formatValue(meta: ThresholdRowMeta, value: number): string {
    if (meta.kind === 'duration') {
      if (value >= 3_600_000 && value % 3_600_000 === 0) {
        const hours = value / 3_600_000
        return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
      }
      if (value >= 60_000 && value % 60_000 === 0) return `${value / 60_000} min`
      return Format.duration(value)
    }
    if (meta.kind === 'thousands') return Format.thousands(value)
    if (meta.kind === 'calls') return `${value} ${value === 1 ? 'call' : 'calls'}`
    return String(value)
  }
}
