import { Dom } from '../../viewer/client/dom'
import type { JudgeDisplayRow } from '../report-data'
import { CopyCommandBox } from './copy-command-box'
import { HoverNote } from './hover-note'
import type { PageContext } from './page-registry'
import { SETTINGS_WORDS } from './words/settings-words'

const W = SETTINGS_WORDS.judge

/** Read-only Settings page: AI check judge (Penpot board 22). */
export class SettingsJudgePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const judge = ctx.data.judge
    const rows = judge.rows.length > 0 ? judge.rows : W.fallbackRows

    const crumb = Dom.el('a', { class: 'tm-btn-link', href: '#overview' }, W.breadcrumb)
    crumb.addEventListener('click', (e: Event) => {
      e?.preventDefault?.()
      ctx.state.set({ openMenu: 'settings' })
      ctx.rerender()
    })

    const localStatus = judge.localFound
      ? `Local model ${judge.localFound} found on this machine — switch with /tracemill judge local`
      : W.noLocalModel

    const statusLine = Dom.el('p', { class: 'tm-banner info', role: 'status' },
      Dom.el('span', {},
        Dom.el('strong', {}, `Using now: ${judge.activeLabel}. `),
        localStatus, judge.answers ? ` Last build judged ${judge.answers.yes + judge.answers.no + judge.answers.unsure} steps (${judge.answers.yes} yes, ${judge.answers.no} no, ${judge.answers.unsure} unsure).` : '', judge.notice ? ` ${judge.notice}` : ''))

    const thead = Dom.el('thead', {},
      Dom.el('tr', {}, ...W.columns.map((col) => Dom.el('th', { scope: 'col' }, col))))

    const tbody = Dom.el('tbody', {}, ...rows.map((row) => SettingsJudgePage.row(row, row.id === judge.active)))

    const changeSection = Dom.el('section', {},
      Dom.el('h3', {}, W.changeHeading),
      CopyCommandBox.render(W.slashCommand),
      CopyCommandBox.render(`bun ${ctx.data.cliPath} config judge <name>`),
      Dom.el('p', { class: 'tm-muted' }, W.changeNote),
      Dom.el('p', { class: 'tm-muted' }, W.confirmSendNote))

    const whySection = Dom.el('section', {},
      Dom.el('h3', {}, W.whyHeading),
      Dom.el('p', { class: 'tm-muted' }, W.whyBody))

    const footerRow = Dom.el('p', { class: 'tm-muted' },
      Dom.el('strong', {}, `${W.evalToolsLink} `),
      W.evalToolsPlanned)

    host.appendChild(Dom.el('section', {},
      Dom.el('nav', { 'aria-label': 'Breadcrumb' }, crumb),
      Dom.el('h2', { class: 'tm-page-h' }, W.heading),
      Dom.el('p', { class: 'tm-page-sub' }, W.subtitle),
      statusLine,
      Dom.el('table', { class: 'tm-table' }, thead, tbody),
      Dom.el('hr', { class: 'tm-divider' }),
      changeSection,
      Dom.el('hr', { class: 'tm-divider' }),
      whySection,
      footerRow))
  }

  private static row(row: JudgeDisplayRow, selected: boolean): HTMLElement {
    const marker = Dom.el('span', {
      class: selected ? 'tm-dot accent' : 'tm-dot',
      'aria-hidden': 'true',
    }, '')
    const judgeCell = Dom.el('td', {},
      Dom.el('div', {}, marker, Dom.el('strong', {}, row.name)),
      Dom.el('div', { class: 'tm-muted' }, row.subtitle))

    const tested = row.testedRight !== null && row.testedOf !== null
    const triggerLabel = tested ? `${row.testedRight} right of ${row.testedOf}` : W.notTested
    const note = HoverNote.trigger(triggerLabel, W.hoverBody, W.hoverTitle)
    const testedKids: (Node | string)[] = [note]
    if (tested) {
      const passes = (row.testedRight as number) >= W.passAt
      testedKids.push(Dom.el('div', { class: passes ? 'tm-good' : 'tm-warn' }, passes ? W.passNote : W.roughNote))
    }

    return Dom.el('tr', {
      'data-judge-id': row.id,
      ...(selected ? { class: 'selected' } : {}),
    },
      judgeCell,
      Dom.el('td', {}, row.licence),
      Dom.el('td', {}, row.runsWhere),
      Dom.el('td', {}, row.cost),
      Dom.el('td', {}, ...testedKids))
  }
}
