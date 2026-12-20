import { FailureModeTaxonomy } from '../../failure-modes/failure-mode-taxonomy'
import type { FixOption } from '../../fixes/fix-option'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { FailureModeSummary } from '../report-data'
import { CopyCommandBox } from './copy-command-box'
import { HoverNote } from './hover-note'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { PROBLEMS_WORDS } from './words/problems-words'

const W = PROBLEMS_WORDS.causes

const FIX_RANK_ORDER: Record<FixOption['kind'], number> = {
  tool: 0,
  hook: 0,
  claude_md: 1,
  guard: 2,
}

export class ProblemsCausesPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    const modes = ctx.data.failureModes.map((m) => ProblemsCausesPage.normalize(m))
    if (modes.length === 0) {
      host.appendChild(Dom.el('div', { class: 'tm-causes-empty' },
        Dom.el('h2', { class: 'tm-page-h' }, W.railTitle),
        Dom.el('p', { class: 'tm-empty-note' }, W.empty)))
      return
    }

    let selectedId = ctx.route.id && modes.some((m) => m.id === ctx.route.id)
      ? ctx.route.id
      : modes[0].id

    const railList = Dom.el('div', { class: 'tm-causes-list', role: 'list' })
    const detail = Dom.el('section', { class: 'tm-causes-detail' })

    const draw = (): void => {
      Dom.clear(railList)
      for (const mode of modes) {
        const active = mode.id === selectedId
        const dotClass = mode.count >= 6 ? 'tm-dot bad' : mode.count >= 4 ? 'tm-dot warn' : 'tm-dot accent'
        const btn = Dom.el('button', {
          type: 'button',
          class: active ? 'tm-cause-item active' : 'tm-cause-item',
          'aria-current': active ? 'true' : 'false',
        },
          Dom.el('span', { class: dotClass }),
          Dom.el('span', { class: 'tm-cause-name' }, mode.displayName),
          Dom.el('span', { class: 'tm-cause-count tm-muted' }, String(mode.count)))
        btn.addEventListener('click', () => {
          selectedId = mode.id
          draw()
        })
        railList.appendChild(btn)
      }

      const activeMode = modes.find((m) => m.id === selectedId) ?? modes[0]
      Dom.clear(detail)
      ProblemsCausesPage.renderDetail(detail, activeMode, ctx.data.cliPath)
    }

    draw()

    const rail = Dom.el('aside', { class: 'tm-causes-rail' },
      Dom.el('h2', { class: 'tm-page-h' }, W.railTitle),
      Dom.el('p', { class: 'tm-page-sub' }, W.railSub),
      railList)

    host.appendChild(Dom.el('div', { class: 'tm-grid-2 tm-causes-layout' }, rail, detail))
  }

  private static normalize(mode: FailureModeSummary): FailureModeSummary & { displayName: string; displayId: string } {
    const isUnclassified = !mode.id || mode.id === 'unclassified'
    const fallbackName = isUnclassified ? W.unclassifiedName : FailureModeTaxonomy.label(mode.id)
    const displayName = mode.name.trim() ? mode.name : fallbackName
    return {
      ...mode,
      displayId: isUnclassified ? 'unclassified' : mode.id,
      displayName: isUnclassified && !mode.name.trim() ? W.unclassifiedName : displayName,
      summary: mode.summary || (isUnclassified ? W.unclassifiedSummary : ''),
    }
  }

  private static renderDetail(
    host: HTMLElement,
    mode: FailureModeSummary & { displayName: string; displayId: string },
    cliPath: string,
  ): void {
    const dotClass = mode.count >= 6 ? 'tm-dot bad' : mode.count >= 4 ? 'tm-dot warn' : 'tm-dot accent'
    const titleKids: (Node | string)[] = [
      Dom.el('span', { class: dotClass }),
      mode.displayName,
    ]
    if (mode.lowConfidence) {
      titleKids.push(' ')
      titleKids.push(HoverNote.trigger(W.lowConfLabel, mode.handcheckNote ?? W.lowConfFallback, W.lowConfTitle))
    }

    host.appendChild(Dom.el('h2', { class: 'tm-page-h tm-cause-title' }, ...titleKids))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, mode.summary))

    const kpis = Dom.el('div', { class: 'tm-kpi-row tm-cause-kpis' },
      Dom.el('div', { class: 'tm-kpi' },
        Dom.el('span', { class: 'tm-kpi-val' }, String(mode.count)),
        Dom.el('span', { class: 'tm-kpi-lbl' }, `times, in ${mode.sessions} ${mode.sessions === 1 ? 'session' : 'sessions'}`)),
      Dom.el('div', { class: 'tm-kpi' },
        Dom.el('span', { class: 'tm-kpi-val' }, mode.rateLabel),
        Dom.el('span', { class: 'tm-kpi-lbl' }, 'rate')),
      Dom.el('div', { class: 'tm-kpi' },
        Dom.el('span', { class: 'tm-kpi-val' }, `about ${Format.duration(mode.lostMs)}`),
        Dom.el('span', { class: 'tm-kpi-lbl' }, 'lost')))
    host.appendChild(kpis)

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.happenedTitle))

    const shown = mode.sampleEvents.slice(0, 3)
    const evList = Dom.el('div', { class: 'tm-cause-events' })
    for (const ev of shown) {
      const outcomeText = typeof ev.outcome === 'string'
        ? ev.outcome
        : (ev.outcome as unknown as { status?: string } | undefined)?.status ?? 'unknown'
      const outcomeCls = outcomeText === 'ok' ? 'tm-good' : 'tm-bad'
      evList.appendChild(Dom.el('a', {
        class: 'tm-pop-link tm-cause-ev',
        href: ReportRouter.link('work', 'event', ev.id),
      },
        Dom.el('span', { class: 'tm-mono tm-muted' }, String(ev.time ?? '')),
        Dom.el('strong', {}, String(ev.tool ?? '')),
        Dom.el('span', { class: 'tm-mono' }, String(ev.target ?? '')),
        Dom.el('span', { class: outcomeCls }, outcomeText)))
    }
    host.appendChild(evList)
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' },
      `${shown.length} of ${mode.count} shown · `,
      Dom.el('a', {
        class: 'tm-btn-link',
        href: ReportRouter.link('work', 'tasks', undefined, { filter: mode.displayId }),
      }, W.openInTasks)))

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.whyTitle))

    const costText = mode.whyTokens === 0 || mode.whySource === 'rule template'
      ? W.templateCost
      : `Recording and counting cost 0 tokens. This analysis is written by ${mode.whySource} from these ${mode.count} events, about ${Format.count(mode.whyTokens)} tokens. It is an inference, so check it against the events.`
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' }, costText))

    const chain = Dom.el('div', { class: 'tm-why-chain' })
    for (let i = 0; i < W.whySteps.length; i++) {
      const stepText = mode.why[i] ?? 'No detail recorded.'
      chain.appendChild(Dom.el('div', { class: 'tm-pop-row tm-why-step' },
        Dom.el('strong', { class: i === W.whySteps.length - 1 ? 'tm-cause-step-last' : '' }, W.whySteps[i]),
        Dom.el('span', {}, stepText)))
    }
    host.appendChild(chain)

    const rerunHost = Dom.el('div', { class: 'tm-rerun-box' })
    const rerunBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.rerunLabel)
    rerunBtn.addEventListener('click', () => {
      Dom.clear(rerunHost)
      rerunHost.appendChild(CopyCommandBox.render(`tracemill why ${mode.displayId}`, 'Copy command'))
    })
    host.appendChild(Dom.el('div', { class: 'tm-cause-rerun' }, rerunBtn, rerunHost))

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.fixesTitle))

    const ranked = [...mode.fixOptions].sort(
      (a, b) => FIX_RANK_ORDER[a.kind] - FIX_RANK_ORDER[b.kind] || a.rank - b.rank,
    )
    if (ranked.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No fix options proposed for this mode yet.'))
    } else {
      for (const opt of ranked) {
        host.appendChild(ProblemsCausesPage.renderFixOption(opt, cliPath))
      }
    }
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.rejectNote))
  }

  private static renderFixOption(opt: FixOption, cliPath: string): HTMLElement {
    const cmdSlot = Dom.el('div', { class: 'tm-fix-action-cmd' })
    const showCmd = (cmd: string): void => {
      Dom.clear(cmdSlot)
      cmdSlot.appendChild(CopyCommandBox.render(cmd))
    }

    const actions = Dom.el('div', { class: 'tm-pill-row tm-fix-actions' })
    const acceptBtn = Dom.el('button', { type: 'button', class: 'tm-btn-primary' }, 'Accept')
    acceptBtn.addEventListener('click', () => showCmd(`bun ${cliPath} fix accept ${opt.id}`))
    const editBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, 'Edit')
    editBtn.addEventListener('click', () => showCmd(`bun ${cliPath} fix edit ${opt.id}`))
    const rejectBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, 'Reject')
    rejectBtn.addEventListener('click', () => showCmd(`bun ${cliPath} fix reject ${opt.id}`))
    actions.appendChild(acceptBtn)
    actions.appendChild(editBtn)
    actions.appendChild(rejectBtn)

    if (opt.kind === 'guard') {
      return Dom.el('details', { class: 'tm-details tm-fix-item', 'data-fix-kind': opt.kind },
        Dom.el('summary', {},
          Dom.el('span', { class: 'tm-dot good' }),
          `Block it: ${opt.title}`,
          ' ',
          Dom.el('span', { class: 'tm-muted' }, `· ${W.guardMeta}`)),
        Dom.el('p', { class: 'tm-page-sub' }, opt.summary),
        Dom.el('p', { class: 'tm-pop-note' }, `Cost: ${opt.cost} · ${opt.evidence}`))
    }

    if (opt.kind === 'claude_md') {
      const kids: (Node | string)[] = [
        Dom.el('p', {}, opt.summary),
        ...(opt.target ? [Dom.el('p', { class: 'tm-pop-note' }, `Added to ${opt.target}`)] : []),
        ...(opt.copy_text ? [CopyCommandBox.render(opt.copy_text)] : []),
        Dom.el('p', { class: 'tm-pop-note' }, `Cost: ${opt.cost} · ${opt.evidence}`),
        actions,
        cmdSlot,
      ]
      return Dom.el('details', { class: 'tm-details tm-fix-item', 'data-fix-kind': opt.kind },
        Dom.el('summary', {},
          Dom.el('span', { class: 'tm-dot warn' }),
          `Guide Claude: ${opt.title}`,
          ' ',
          Dom.el('span', { class: 'tm-muted' }, `· ${W.claudeMdMeta}`)),
        ...kids)
    }

    const badge = opt.kind === 'tool' ? W.toolBadge : W.hookBadge
    const kids: (Node | string)[] = [
      Dom.el('div', { class: 'tm-fix-head' },
        Dom.el('span', { class: 'tm-dot good' }),
        Dom.el('strong', { class: 'tm-good' }, badge),
        ' ',
        Dom.el('span', { class: 'tm-muted' }, W.toolMeta)),
      Dom.el('h4', { class: 'tm-pop-title' }, opt.title),
      Dom.el('p', {}, opt.summary),
      ...(opt.target ? [Dom.el('p', { class: 'tm-pop-note' }, `Added to ${opt.target}`)] : []),
      ...(opt.config_text ? [Dom.el('pre', { class: 'tm-mono tm-fix-config' }, opt.config_text)] : []),
      ...(opt.copy_text ? [CopyCommandBox.render(opt.copy_text)] : []),
      Dom.el('p', { class: 'tm-pop-note' }, `Cost: ${opt.cost} · ${opt.evidence}`),
      actions,
      cmdSlot,
    ]
    return Dom.el('article', { class: 'tm-fix-item tm-fix-primary', 'data-fix-kind': opt.kind }, ...kids)
  }
}
