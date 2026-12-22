import { StepWords } from './words/step-words'
import { FailureModeTaxonomy } from '../../failure-modes/failure-mode-taxonomy'
import type { FixOption } from '../../fixes/fix-option'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { FailureModeSummary } from '../report-data'
import { AnswerHeader } from './ui/answer-header'
import { CopyCommandBox } from './copy-command-box'
import { EmptyState } from './ui/empty-state'
import { HoverNote } from './hover-note'
import { Motion } from './ui/motion'
import { NextLink } from './ui/next-link'
import { TerminalPanel } from './ui/terminal-panel'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { OverviewWords } from './words/overview-words'
import { CAUSES_V093_WORDS } from './words/causes-v093-words'

const W = CAUSES_V093_WORDS

const SPEND_ID = 'cost'
const MINUTE_MS = 60_000
const TOP_SHARE = 0.8
const MAX_HEADLINE_PATTERNS = 3
const MAX_EVENTS = 3

const FIX_RANK_ORDER: Record<FixOption['kind'], number> = {
  tool: 0,
  hook: 0,
  claude_md: 1,
  guard: 2,
}

type CauseMode = FailureModeSummary & { displayName: string; displayId: string }

export class ProblemsCausesPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    const all = ctx.data.failureModes.map((m) => ProblemsCausesPage.normalize(m))
    const failures = all
      .filter((m) => m.id !== SPEND_ID)
      .sort((a, b) => b.lostMs - a.lostMs || b.count - a.count)
    const spend = all.find((m) => m.id === SPEND_ID)
    const sessions = new Set(ctx.events.map((e) => e.session_id)).size
    const steps = ctx.events.length
    const totalMs = ctx.events.reduce((sum, e) => sum + (e.duration_ms || 0), 0)
    const nextLinks = NextLink.row(
      NextLink.render(W.nextFilesQ, W.nextFilesLabel, ReportRouter.link('problems', 'files')),
      NextLink.render(W.nextEvidenceQ, W.nextEvidenceLabel, ReportRouter.link('problems', 'evidence')),
    )

    if (failures.length === 0 && ctx.data.health?.dbUnreadable) {
      host.appendChild(AnswerHeader.render({ question: W.question, headline: OverviewWords.PROBLEMS_NOT_READ }))
      host.appendChild(nextLinks)
      return
    }
    if (failures.length === 0) {
      host.appendChild(AnswerHeader.render({ question: W.question, headline: W.headlineEmpty }))
      host.appendChild(EmptyState.render({
        title: W.emptyTitle,
        body: ProblemsCausesPage.fill(W.emptyBody, { sessions, steps }),
      }))
      if (spend) host.appendChild(ProblemsCausesPage.spendSection(spend))
      host.appendChild(nextLinks)
      return
    }

    host.appendChild(AnswerHeader.render({
      question: W.question,
      headline: ProblemsCausesPage.headline(failures, OverviewWords.inPeriod(ctx.data.periodLabel)),
      sub: ProblemsCausesPage.fill(ProblemsCausesPage.isMeasured(failures) ? W.sub : W.subUnmeasured, { sessions }),
    }))

    const selectedId = ctx.route.id && failures.some((m) => m.displayId === ctx.route.id)
      ? ctx.route.id
      : failures[0].displayId
    const selected = failures.find((m) => m.displayId === selectedId) ?? failures[0]

    const list = Dom.el('div', { class: 'tm-causes-list', role: 'list' })
    const measured = ProblemsCausesPage.isMeasured(failures)
    const maxLost = Math.max(...failures.map((m) => m.lostMs))
    const maxCount = Math.max(...failures.map((m) => m.count))
    failures.forEach((m, i) => {
      const active = m.displayId === selectedId
      const share = measured ? m.lostMs / maxLost : (maxCount > 0 ? m.count / maxCount : 0)
      const btn = Dom.el('button', {
        type: 'button',
        class: active ? 'tm-cause-item active' : 'tm-cause-item',
        'aria-current': active ? 'true' : 'false',
      },
        Dom.el('span', { class: i === 0 ? 'tm-causes-dot tm-causes-dot-top' : 'tm-causes-dot' }),
        Dom.el('span', { class: 'tm-cause-name' }, m.displayName),
        Dom.el('span', { class: 'tm-causes-track', 'aria-hidden': 'true' },
          Dom.el('span', {
            class: active ? 'tm-causes-fill active' : 'tm-causes-fill',
            style: `width:${Math.round(share * 100)}%`,
          })),
        Dom.el('span', { class: 'tm-mono tm-cause-min' },
          measured ? ProblemsCausesPage.minutesLabel(m.lostMs) : ProblemsCausesPage.fill(W.timesCount, { count: m.count })))
      btn.addEventListener('click', () => ctx.navigate(ReportRouter.link('problems', 'causes', m.displayId)))
      list.appendChild(btn)
    })

    const rail = Dom.el('aside', { class: 'tm-causes-rail' }, list)
    if (spend) rail.appendChild(ProblemsCausesPage.spendSection(spend))

    const detail = Dom.el('section', { class: 'tm-causes-detail' })
    ProblemsCausesPage.renderDetail(detail, selected, {
      cliPath: ctx.data.cliPath,
      totalMs,
      totalSessions: sessions,
    })

    host.appendChild(Dom.el('div', { class: 'tm-grid-2 tm-causes-layout' }, rail, detail))
    host.appendChild(nextLinks)
  }

  private static normalize(mode: FailureModeSummary): CauseMode {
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

  private static isMeasured(failures: CauseMode[]): boolean {
    return failures.some((m) => m.lostMs > 0)
  }

  private static minutesLabel(ms: number): string {
    const minutes = Math.round(ms / MINUTE_MS)
    return minutes === 0 ? W.underMinute : `${minutes} ${W.minuteUnit}`
  }

  private static headline(failures: CauseMode[], period: string): string {
    const top = failures[0]
    if (!ProblemsCausesPage.isMeasured(failures)) {
      return ProblemsCausesPage.fill(W.headlineUnmeasured, { top: top.displayName, count: top.count, period })
    }
    const measured = failures.filter((m) => m.lostMs > 0)
    const totalMs = measured.reduce((sum, m) => sum + m.lostMs, 0)
    const total = Math.round(totalMs / MINUTE_MS)
    if (total === 0) return ProblemsCausesPage.fill(W.headlineSmall, { top: top.displayName, period })
    if (measured.length === 1) {
      return ProblemsCausesPage.fill(W.headlineOne, { top: top.displayName, lost: total, period })
    }
    let covered = 0
    let n = 0
    for (const m of measured.slice(0, MAX_HEADLINE_PATTERNS)) {
      covered += m.lostMs
      n += 1
      if (covered >= TOP_SHARE * totalMs) break
    }
    const lost = Math.round(covered / MINUTE_MS)
    if (n === 1) {
      return ProblemsCausesPage.fill(W.headlineTop, { top: top.displayName, lost, total, period })
    }
    return ProblemsCausesPage.fill(lost === total ? W.headlineAll : W.headlineMany, { count: n, lost, total, top: top.displayName, period })
  }

  private static spendSection(spend: CauseMode): HTMLElement {
    return Dom.el('div', { class: 'tm-causes-spend' },
      Dom.el('h3', { class: 'tm-pop-title' }, W.spendTitle),
      Dom.el('div', { class: 'tm-causes-spend-row' },
        Dom.el('span', { class: 'tm-causes-dot' }),
        Dom.el('span', { class: 'tm-cause-name' }, spend.displayName),
        Dom.el('span', { class: 'tm-mono' }, Format.tokens(spend.tokens)),
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('compare', 'cost') }, W.openCost)))
  }

  private static renderDetail(
    host: HTMLElement,
    mode: CauseMode,
    info: { cliPath: string; totalMs: number; totalSessions: number },
  ): void {
    const titleKids: (Node | string)[] = [mode.displayName]
    if (mode.lowConfidence) {
      titleKids.push(Dom.el('span', { class: 'tm-causes-conf' },
        Dom.el('span', { class: 'tm-dot' }),
        HoverNote.trigger(W.lowConfLabel, mode.handcheckNote ?? W.lowConfFallback, W.lowConfTitle)))
    }
    host.appendChild(Dom.el('h2', { class: 'tm-page-h tm-cause-title' }, ...titleKids))

    const lostText = mode.lostMs <= 0
      ? W.notMeasured
      : info.totalMs > 0
        ? ProblemsCausesPage.fill(W.anchorLost, {
          lost: Format.duration(mode.lostMs),
          total: Format.duration(info.totalMs),
          pct: Math.round((mode.lostMs / info.totalMs) * 100),
        })
        : ProblemsCausesPage.fill(W.anchorLostOnly, { lost: Format.duration(mode.lostMs) })
    host.appendChild(Dom.el('div', { class: 'tm-causes-anchors' },
      Dom.el('span', {}, lostText),
      Dom.el('span', {}, mode.rateLabel),
      Dom.el('span', {}, ProblemsCausesPage.fill(W.anchorSessions, {
        count: mode.count,
        sessions: mode.sessions,
        total: info.totalSessions,
      }))))

    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.happenedTitle))
    const shown = mode.sampleEvents.slice(0, MAX_EVENTS)
    const evList = Dom.el('div', { class: 'tm-causes-happened' })
    for (const ev of shown) {
      const outcomeText = typeof ev.outcome === 'string'
        ? ev.outcome
        : (ev.outcome as unknown as { status?: string } | undefined)?.status ?? 'unknown'
      // same rule as Work: only a recorded failure is red; no result is muted, not a failure
      const outcomeCls = outcomeText === 'ok' ? 'tm-good' : outcomeText === 'fail' ? 'tm-bad' : 'tm-muted'
      evList.appendChild(Dom.el('a', {
        class: 'tm-causes-ev',
        href: ReportRouter.link('work', 'event', ev.id),
      },
        Dom.el('span', { class: 'tm-muted' }, String(ev.time ?? '')),
        Dom.el('span', {}, StepWords.tool(String(ev.tool ?? ''))),
        Dom.el('span', {}, String(ev.target ?? '')),
        Dom.el('span', { class: outcomeCls }, StepWords.outcome(outcomeText))))
    }
    host.appendChild(evList)
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' },
      `${ProblemsCausesPage.fill(W.shownNote, { shown: shown.length, count: mode.count })} · `,
      Dom.el('a', {
        class: 'tm-btn-link',
        href: ReportRouter.link('work', 'tasks', undefined, { mode: mode.displayId }),
      }, W.openInTasks)))

    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.whyTitle))
    const costText = mode.whyTokens === 0 || mode.whySource === 'rule template'
      ? W.templateCost
      : ProblemsCausesPage.fill(W.llmCost, {
        source: mode.whySource,
        count: mode.count,
        tokens: Format.count(mode.whyTokens),
      })
    host.appendChild(Dom.el('p', { class: 'tm-muted' }, costText))
    for (const line of mode.why) {
      host.appendChild(Dom.el('p', { class: 'tm-causes-why' }, line))
    }
    const rerunHost = Dom.el('div', { class: 'tm-rerun-box' })
    const rerunBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.rerunLabel)
    rerunBtn.addEventListener('click', () => {
      Dom.clear(rerunHost)
      rerunHost.appendChild(CopyCommandBox.render(`tracemill why ${mode.displayId}`, 'Copy command'))
    })
    host.appendChild(Dom.el('div', { class: 'tm-cause-rerun' }, rerunBtn, rerunHost))

    host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.fixTitle))
    const ranked = [...mode.fixOptions].sort(
      (a, b) => FIX_RANK_ORDER[a.kind] - FIX_RANK_ORDER[b.kind] || a.rank - b.rank,
    )
    const primary = ranked.find((o) => !o.planned)
    if (!primary) {
      host.appendChild(Dom.el('p', { class: 'tm-muted' }, W.noFix))
    } else {
      host.appendChild(ProblemsCausesPage.renderPrimaryFix(primary, info.cliPath, mode.why[0]))
    }
    const others = ranked.filter((o) => o !== primary)
    if (others.length > 0) {
      host.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.otherTitle))
      for (const opt of others) {
        host.appendChild(Dom.el('div', { class: 'tm-causes-other' },
          Dom.el('p', {}, Dom.el('strong', {}, opt.title), opt.planned ? Dom.el('span', { class: 'tm-muted' }, ` · ${W.planned}`) : ''),
          Dom.el('p', { class: 'tm-muted' }, opt.summary)))
      }
    }
    host.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.rejectNote))
  }

  private static renderPrimaryFix(opt: FixOption, cliPath: string, whyLine?: string): HTMLElement {
    let copy: HTMLElement | undefined
    if (opt.kind === 'hook') {
      const text = opt.config_text || opt.copy_text
      if (text) copy = CopyCommandBox.render(text, W.copyHook)
    } else if (opt.kind === 'claude_md') {
      if (opt.copy_text) copy = CopyCommandBox.render(opt.copy_text, W.copyLine)
    } else if (opt.copy_text) {
      copy = CopyCommandBox.render(opt.copy_text, W.copyCommand)
    }
    const lines: Array<Array<{ text: string; tone: 'ink' | 'muted' | 'good' | 'bad' | 'accent' }>> = [
      [{ text: W.helpWord, tone: 'good' }, { text: `: ${opt.title}`, tone: 'ink' }],
      [{ text: opt.summary, tone: 'ink' }],
    ]
    if (whyLine) lines.push([{ text: whyLine, tone: 'muted' }])
    const term = TerminalPanel.render({
      title: W.fixTitle,
      lines,
      ...(copy ? { action: Dom.el('div', { class: 'tm-causes-copy' }, copy) } : {}),
    })
    Motion.onVisible(term.el, term.play)
    const kids: (Node | string)[] = [
      term.el,
      Dom.el('p', { class: 'tm-muted' }, `${W.costLabel}: ${opt.cost}`),
      Dom.el('p', { class: 'tm-muted' }, opt.evidence),
    ]

    const cmdSlot = Dom.el('div', { class: 'tm-fix-action-cmd' })
    const showCmd = (cmd: string): void => {
      Dom.clear(cmdSlot)
      cmdSlot.appendChild(CopyCommandBox.render(cmd))
    }
    const actions = Dom.el('div', { class: 'tm-pill-row tm-fix-actions' })
    const acceptBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.accept)
    acceptBtn.addEventListener('click', () => showCmd(`bun ${cliPath} fix accept ${opt.id}`))
    const editBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.edit)
    editBtn.addEventListener('click', () => showCmd(`bun ${cliPath} fix edit ${opt.id} --text "your wording"`))
    const rejectBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.reject)
    rejectBtn.addEventListener('click', () => showCmd(`bun ${cliPath} fix reject ${opt.id}`))
    actions.appendChild(acceptBtn)
    actions.appendChild(editBtn)
    actions.appendChild(rejectBtn)
    kids.push(actions, cmdSlot)

    return Dom.el('article', { class: 'tm-causes-fix', 'data-fix-kind': opt.kind }, ...kids)
  }

  private static fill(template: string, values: Record<string, string | number>): string {
    return Object.entries(values).reduce((text, [key, value]) => text.split(`{${key}}`).join(String(value)), template)
  }
}
