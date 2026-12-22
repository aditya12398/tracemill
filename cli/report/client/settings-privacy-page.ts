import { Dom } from '../../viewer/client/dom'
import { CopyCommandBox } from './copy-command-box'
import type { PageContext } from './page-registry'
import { SETTINGS_WORDS } from './words/settings-words'

const W = SETTINGS_WORDS.privacy

/** Read-only Settings page: Privacy and data (Penpot board 24). */
export class SettingsPrivacyPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const project = ctx.data.caseName || '<project>'

    const crumb = Dom.el('a', { class: 'tm-btn-link', href: '#overview' }, SETTINGS_WORDS.breadcrumbRoot)
    crumb.addEventListener('click', (e: Event) => {
      e?.preventDefault?.()
      ctx.state.set({ openMenu: 'settings' })
      ctx.rerender()
    })

    const contentStatus = Dom.el('p', { class: 'tm-banner info', role: 'status' },
      `Content capture: ${ctx.data.contentOn ? 'on' : 'off'}`)

    const listCol = (heading: string, items: readonly string[]): HTMLElement =>
      Dom.el('section', {},
        Dom.el('h3', {}, heading),
        Dom.el('ul', {}, ...items.map((item) => Dom.el('li', {}, item))))

    const sentTable = Dom.el('table', { class: 'tm-table' },
      Dom.el('thead', {}, Dom.el('tr', {}, ...W.sentColumns.map((c) => Dom.el('th', {}, c)))),
      Dom.el('tbody', {}, ...W.sentRows.map(([what, where, when, commands]) =>
        Dom.el('tr', {},
          Dom.el('td', {}, Dom.el('strong', {}, what)),
          Dom.el('td', {}, where),
          Dom.el('td', { class: 'tm-muted' }, when),
          Dom.el('td', {}, ...commands.map((command) => CopyCommandBox.render(command)))))))

    const dataRow = (label: string, command: string): HTMLElement =>
      Dom.el('tr', {},
        Dom.el('td', {}, label),
        Dom.el('td', {}, CopyCommandBox.render(command)))

    const yourDataTable = Dom.el('table', { class: 'tm-table' },
      Dom.el('tbody', {},
        dataRow(W.deleteLabel, `tracemill forget ${project}`),
        dataRow(W.exportAllLabel, `tracemill export ${project} --format csv`),
        dataRow(W.exportTextLabel, `tracemill export ${project} --with-text`)))

    host.appendChild(Dom.el('section', {},
      Dom.el('nav', { 'aria-label': 'Breadcrumb' }, crumb),
      Dom.el('h2', { class: 'tm-page-h' }, W.heading),
      Dom.el('p', { class: 'tm-page-sub' }, W.subtitle),
      contentStatus,
      Dom.el('div', { class: 'tm-grid-3' },
        listCol(W.recordedHeading, W.recorded),
        listCol(W.notRecordedHeading, W.notRecorded),
        listCol(W.whereHeading, W.where)),
      Dom.el('hr', { class: 'tm-divider' }),
      Dom.el('section', {},
        Dom.el('h3', {}, W.sentHeading),
        sentTable),
      Dom.el('hr', { class: 'tm-divider' }),
      Dom.el('section', {},
        Dom.el('h3', {}, W.yourDataHeading),
        yourDataTable)))
  }
}
