import { Conformance, type Breach, type RuleResult } from '../../../hooks/process/conformance/conformance'
import { ChecksView } from '../../viewer/client/checks-view'
import { Dom } from '../../viewer/client/dom'
import { CopyCommandBox } from './copy-command-box'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { PROBLEMS_WORDS, type GuardMode, type GuardSpec } from './words/problems-words'

const W = PROBLEMS_WORDS.rules
const BREACH_PREVIEW = 3

export class ProblemsRulesPage {
  static render(host: HTMLElement, ctx: PageContext, ruleId?: string): void {
    Dom.clear(host)

    const results = Conformance.of(ctx.events, ctx.data.config)
    const guards = W.defaultGuards
    const totalFired = guards.reduce((n, g) => n + g.fired7d, 0)
    const headline = `${ChecksView.sentence(results)}${totalFired > 0 ? ` Guards spoke up ${totalFired} times this week.` : ''}`

    host.appendChild(Dom.el('h2', { class: 'tm-page-h' }, headline))

    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'Rules'))
    const rulesWrap = Dom.el('div', { class: 'tm-rules-list' })
    const initialOpenId = ruleId ?? ctx.route.id
    for (const r of results) {
      rulesWrap.appendChild(ProblemsRulesPage.renderRuleRow(r, r.id === initialOpenId))
    }
    host.appendChild(rulesWrap)
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.footer))

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(Dom.el('div', { class: 'tm-guards-head' },
      Dom.el('h3', { class: 'tm-pop-title' }, W.guardsTitle),
      Dom.el('span', { class: 'tm-warn' }, W.experimental)))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, W.guardsSub))

    const tbody = Dom.el('tbody', {})
    for (const guard of guards) {
      tbody.appendChild(ProblemsRulesPage.renderGuardRow(guard, ctx.data.cliPath))
    }
    host.appendChild(Dom.el('table', { class: 'tm-table tm-guards-table' },
      Dom.el('thead', {}, Dom.el('tr', {},
        Dom.el('th', {}, 'Guard'),
        Dom.el('th', {}, 'Mode'),
        Dom.el('th', {}, 'Fired, last 7 days'),
        Dom.el('th', {}, 'Overridden'),
        Dom.el('th', {}, 'Checked on your logs'))),
      tbody))
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.guardsFooter))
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
        const more = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, `▸ ${rest} more`)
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
        Dom.el('div', { class: 'tm-muted' }, r.builtIn ? W.builtIn : W.custom)),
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

  /** Guard mode buttons are strictly read-only: clicking shows a CopyCommandBox and NEVER mutates config. */
  private static renderGuardRow(guard: GuardSpec, cliPath: string): HTMLElement {
    const cmdSlot = Dom.el('div', { class: 'tm-guard-cmd' })
    const modes: Array<{ key: GuardMode; label: string }> = [
      { key: 'off', label: 'Off' },
      { key: 'warn', label: 'Warn' },
      { key: 'block', label: 'Block' },
    ]
    const modeButtons = modes.map((m) => {
      const isCurrent = guard.defaultMode === m.key
      const btn = Dom.el('button', {
        type: 'button',
        class: isCurrent ? 'tm-btn-subtle active' : 'tm-btn-subtle',
        'data-guard-mode': m.key,
        'aria-pressed': String(isCurrent),
      },
        ...(isCurrent ? [Dom.el('span', { class: m.key === 'block' ? 'tm-dot bad' : 'tm-dot warn' })] : []),
        m.label)
      btn.addEventListener('click', () => {
        Dom.clear(cmdSlot)
        cmdSlot.appendChild(CopyCommandBox.render(`bun ${cliPath} config rules.${guard.id} ${m.key}`))
      })
      return btn
    })

    const checkedCls = guard.tone === 'good' ? 'tm-good' : 'tm-muted'
    return Dom.el('tr', { class: 'tm-guard-row', 'data-guard-id': guard.id },
      Dom.el('td', {},
        Dom.el('strong', {}, guard.name),
        Dom.el('div', { class: 'tm-muted' }, guard.description),
        cmdSlot),
      Dom.el('td', {}, Dom.el('div', { class: 'tm-pill-row', role: 'group', 'aria-label': `${guard.name} mode` }, ...modeButtons)),
      Dom.el('td', { class: 'tm-mono' }, String(guard.fired7d)),
      Dom.el('td', { class: 'tm-mono' }, String(guard.overridden)),
      Dom.el('td', { class: checkedCls }, guard.checkedNote))
  }
}
