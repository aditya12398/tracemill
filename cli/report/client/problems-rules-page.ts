import { Conformance, type Breach, type RuleResult } from '../../../hooks/process/conformance/conformance'
import { ChecksView } from '../../viewer/client/checks-view'
import { Dom } from '../../viewer/client/dom'
import { CliCommand } from './cli-command'
import { CopyCommandBox } from './copy-command-box'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import type { GuardState } from '../../guards/guard-status'
import { PROBLEMS_WORDS } from './words/problems-words'

const W = PROBLEMS_WORDS.rules
const BREACH_PREVIEW = 3

export class ProblemsRulesPage {
  static render(host: HTMLElement, ctx: PageContext, ruleId?: string): void {
    Dom.clear(host)

    const results = Conformance.of(ctx.events, ctx.data.config)
    host.appendChild(Dom.el('h2', { class: 'tm-page-h' }, ChecksView.sentence(results)))

    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'Rules'))
    const rulesWrap = Dom.el('div', { class: 'tm-rules-list' })
    const initialOpenId = ruleId ?? ctx.route.id
    for (const r of results) {
      rulesWrap.appendChild(ProblemsRulesPage.renderRuleRow(r, r.id === initialOpenId))
    }
    host.appendChild(rulesWrap)
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.footer))

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.guardsTitle))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, W.guardsSub))
    ProblemsRulesPage.renderGuards(host, ctx)
  }

  private static renderRuleRow(r: RuleResult, openInitially: boolean): HTMLElement {
    const share = r.applies === 0 ? 0 : Math.round((100 * r.held) / r.applies)
    let expanded = openInitially
    let showAllBreaches = false

    const breachesHost = Dom.el('div', { class: 'tm-rule-breaches', ...(expanded ? {} : { hidden: '' }) })

    const drawBreaches = (): void => {
      Dom.clear(breachesHost)
      if (r.broken.length === 0) {
        breachesHost.appendChild(Dom.el('p', { class: 'tm-muted' }, 'No tasks broke this rule in the selected sessions.'))
        return
      }
      const list = showAllBreaches ? r.broken : r.broken.slice(0, BREACH_PREVIEW)
      for (const b of list) breachesHost.appendChild(ProblemsRulesPage.renderBreach(b))
      const rest = r.broken.length - list.length
      if (rest > 0) {
        const more = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.moreBroke(rest))
        more.addEventListener('click', () => {
          showAllBreaches = true
          drawBreaches()
        })
        breachesHost.appendChild(more)
      }
    }

    drawBreaches()

    const toggleLabel = r.broken.length > 0 ? `${r.broken.length} broke it ▸` : ''
    const toggleBtn = toggleLabel
      ? Dom.el('button', {
        type: 'button',
        class: 'tm-btn-link tm-bad',
        'aria-expanded': String(expanded),
      }, toggleLabel)
      : Dom.el('span', { class: 'tm-muted' }, '')

    if (toggleBtn.nodeName === 'button') {
      toggleBtn.addEventListener('click', () => {
        expanded = !expanded
        if (expanded) breachesHost.removeAttribute('hidden')
        else breachesHost.setAttribute('hidden', '')
        toggleBtn.setAttribute('aria-expanded', String(expanded))
      })
    }

    const head = Dom.el('div', { class: 'tm-pop-row tm-rule-row' },
      Dom.el('div', {},
        Dom.el('strong', {}, r.name),
        Dom.el('div', { class: 'tm-muted' }, r.builtIn ? W.builtIn : W.custom),
        ...(W.appliesTo[r.id] !== undefined ? [Dom.el('div', { class: 'tm-muted' }, W.appliesTo[r.id]!)] : [])),
      Dom.el('div', { class: 'tm-bar-track tm-rule-track' },
        Dom.el('div', { class: 'tm-bar-fill good', style: `width:${share}%` })),
      Dom.el('span', { class: 'tm-mono' }, r.applies === 0 ? 'Nothing to check yet' : `${r.held} of ${r.applies} tasks`),
      toggleBtn)

    return Dom.el('div', { class: 'tm-rule-item', 'data-rule-id': r.id }, head, breachesHost)
  }

  private static renderBreach(b: Breach): HTMLElement {
    const d = new Date(b.ts)
    const dateStr = `${d.getUTCDate()} ${W.months[d.getUTCMonth()]} ${d.toISOString().slice(11, 16)}`
    return Dom.el('div', { class: 'tm-pop-row tm-breach-row' },
      Dom.el('a', {
        class: 'tm-btn-link',
        href: ReportRouter.link('work', 'tasks', undefined, { task: b.key }),
      }, b.prompt || 'Work with no prompt recorded'),
      Dom.el('span', { class: 'tm-mono tm-muted' }, dateStr),
      Dom.el('span', {}, b.why))
  }

  /** only what is really switched on and what it really did; the page never changes a setting */
  private static renderGuards(host: HTMLElement, ctx: PageContext): void {
    const guards = ctx.data.guards
    if (guards === undefined || guards.length === 0) {
      // one paragraph brings in the command below, so it is introduced once
      host.appendChild(Dom.el('p', {}, `${guards === undefined ? W.guardsUnknown : W.guardsNone} ${W.guardsSee}`))
    } else {
      host.appendChild(Dom.el('table', { class: 'tm-table tm-guards-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...W.guardsHead.map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...guards.map((g) => ProblemsRulesPage.renderGuardRow(g)))))
      host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.guardsFooter))
      host.appendChild(Dom.el('p', { class: 'tm-muted' }, W.guardsSee))
    }
    host.appendChild(CopyCommandBox.render(CliCommand.project('guards', ctx.data.caseName)))
  }

  private static renderGuardRow(g: GuardState): HTMLElement {
    return Dom.el('tr', { class: 'tm-guard-row', 'data-guard-id': g.id },
      Dom.el('td', {}, Dom.el('strong', {}, g.title)),
      Dom.el('td', {}, W.guardMode[g.mode]),
      Dom.el('td', { class: 'tm-mono' }, W.guardTimes(g.fired)),
      Dom.el('td', { class: 'tm-mono' }, W.guardAfter(g.failed, g.worked, g.fired - g.failed - g.worked)),
      Dom.el('td', { class: g.proof === 'proven' ? 'tm-good' : 'tm-muted' }, W.guardProof[g.proof]))
  }
}
