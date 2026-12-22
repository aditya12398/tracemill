import { Conformance } from '../../../hooks/process/conformance/conformance'
import { OverviewWords } from './words/overview-words'
import { Dom } from '../../viewer/client/dom'
import { EvidenceModel, type EvidenceItem } from './evidence-model'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { AnswerHeader } from './ui/answer-header'
import { EmptyState } from './ui/empty-state'
import { NextLink } from './ui/next-link'
import { EVIDENCE_V093_WORDS } from './words/evidence-v093-words'

const W = EVIDENCE_V093_WORDS
const PER_GROUP = 20

/** Diagnostics · Evidence: findings and rules merged into one inbox (v0.9.3). */
export class ProblemsEvidencePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)

    const items = EvidenceModel.items(ctx)
    if (items.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-answer-q' }, W.question))
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: W.emptyBody(ctx.events.length) }))
      host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'files'))))
      return
    }

    const groups = EvidenceModel.groups(items)
    host.appendChild(AnswerHeader.render({
      question: W.question,
      headline: ProblemsEvidencePage.headline(items, groups, OverviewWords.inPeriod(ctx.data.periodLabel)),
      sub: W.sub,
    }))

    const groupParam = ctx.route.query?.group
    const activeGroup = groups.some((g) => g.label === groupParam) ? groupParam as string : W.groups.all
    const ruleIds = [...new Set(items.map((i) => i.ruleId))]
    const ruleParam = ctx.route.query?.rule
    const activeRule = ruleParam && ruleIds.includes(ruleParam) ? ruleParam : ''
    const hrefFor = (group: string, rule: string): string => {
      const query: Record<string, string> = {}
      if (group !== W.groups.all) query.group = group
      if (rule) query.rule = rule
      return ReportRouter.link('problems', 'evidence', undefined, query)
    }

    const tabRow = Dom.el('div', { class: 'tm-evidence-tabs', role: 'group', 'aria-label': 'Finding groups' })
    for (const grp of groups) {
      const on = grp.label === activeGroup
      const tab = Dom.el('button', {
        type: 'button',
        class: on ? 'tm-evidence-tab active' : 'tm-evidence-tab',
        'aria-pressed': String(on),
      }, grp.label, ' ', Dom.el('span', { class: 'tm-evidence-tab-count' }, String(grp.count)))
      tab.addEventListener('click', () => ctx.navigate(hrefFor(grp.label, activeRule)))
      tabRow.appendChild(tab)
    }
    const select = Dom.el('select', { class: 'tm-evidence-rule-select', 'aria-label': W.ruleFilter },
      Dom.el('option', { value: '' }, W.ruleAny),
      ...ruleIds.map((id) => Dom.el('option', {
        value: id,
        ...(id === activeRule ? { selected: '' } : {}),
      }, EvidenceModel.kindLabel(id)))) as HTMLSelectElement
    select.addEventListener('change', () => ctx.navigate(hrefFor(activeGroup, select.value)))
    tabRow.appendChild(Dom.el('label', { class: 'tm-evidence-rule' }, `${W.ruleFilter} ▾ `, select))
    host.appendChild(tabRow)

    const shown = items.filter((i) =>
      (activeGroup === W.groups.all || i.group === activeGroup) && (!activeRule || i.ruleId === activeRule))
    const sessionLabels = ProblemsEvidencePage.sessionShortLabels(ctx)
    const listHost = Dom.el('div', { class: 'tm-evidence-list' })
    const paneHost = Dom.el('div', { class: 'tm-evidence-pane-host' })
    const expanded = new Set<string>()
    let selectedId: string | null = null

    const draw = (): void => {
      Dom.clear(listHost)
      Dom.clear(paneHost)
      const sel = shown.find((i) => i.id === selectedId) ?? shown[0]
      selectedId = sel?.id ?? null

      const byKind = new Map<string, EvidenceItem[]>()
      for (const item of shown) byKind.set(item.kind, [...(byKind.get(item.kind) ?? []), item])
      if (shown.length === 0) listHost.appendChild(Dom.el('p', { class: 'tm-muted' }, W.nothingInGroup))
      for (const [kind, rows] of byKind) {
        listHost.appendChild(Dom.el('h3', { class: 'tm-evidence-group-head' }, `${EvidenceModel.kindLabel(kind)} ${rows.length}`))
        const open = expanded.has(kind)
        for (const item of open ? rows : rows.slice(0, PER_GROUP)) {
          const row = Dom.el('div', {
            class: item.id === selectedId ? 'tm-evidence-row selected' : 'tm-evidence-row',
            role: 'button',
            tabindex: '0',
            'data-item-id': item.id,
            'data-kind': EvidenceModel.kindLabel(item.kind),
            'data-group': item.group,
          },
            Dom.el('span', { class: 'tm-mono tm-muted tm-evidence-time' }, ProblemsEvidencePage.clock(item.time)),
            Dom.el('strong', { class: 'tm-evidence-tool' }, item.tool),
            Dom.el('span', { class: 'tm-mono tm-evidence-target' }, item.target),
            Dom.el('span', { class: 'tm-muted tm-evidence-reason' }, item.reason))
          row.addEventListener('click', () => {
            selectedId = item.id
            draw()
          })
          listHost.appendChild(row)
        }
        if (!open && rows.length > PER_GROUP) {
          const more = Dom.el('button', { type: 'button', class: 'tm-btn-link tm-evidence-more' }, W.showAll(rows.length))
          more.addEventListener('click', () => {
            expanded.add(kind)
            draw()
          })
          listHost.appendChild(more)
        }
      }

      if (sel) paneHost.appendChild(ProblemsEvidencePage.pane(ctx, sel, items, sessionLabels))
    }

    draw()
    host.appendChild(Dom.el('div', { class: 'tm-evidence-layout' }, listHost, paneHost))
    host.appendChild(Dom.el('p', { class: 'tm-pop-note tm-evidence-foot' }, W.footnote))
    host.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'files'))))
  }

  private static headline(items: EvidenceItem[], groups: Array<{ label: string; count: number }>, period: string): string {
    const top = groups.slice(1).reduce((best, g) => (g.count > best.count ? g : best), groups[1])
    const kinds = new Map<string, number>()
    for (const item of items) if (item.group === top.label) kinds.set(item.kind, (kinds.get(item.kind) ?? 0) + 1)
    const [topKind, topKindCount] = [...kinds].reduce((best, k) => (k[1] > best[1] ? k : best), ['', 0])
    const kindLabel = EvidenceModel.kindLabel(topKind).toLowerCase()
    const most = topKindCount * 2 > top.count && kindLabel !== top.label.toLowerCase() ? W.headlineMost(kindLabel) : ''
    return `${items.length} findings ${W.headlineSuffix(period)} ${top.count} were ${top.label.toLowerCase()}${most}.`
  }

  private static pane(ctx: PageContext, item: EvidenceItem, items: EvidenceItem[], sessionLabels: Map<string, string>): HTMLElement {
    const kindLabel = EvidenceModel.kindLabel(item.kind)
    const sessionLabel = sessionLabels.get(item.sessionId) ?? '—'
    const pane = Dom.el('aside', { class: 'tm-evidence-pane', 'data-item-id': item.id })
    pane.appendChild(Dom.el('h3', { class: 'tm-evidence-pane-title' }, kindLabel))
    pane.appendChild(Dom.el('p', { class: 'tm-evidence-tag' },
      Dom.el('span', { class: `tm-evidence-dot ${ProblemsEvidencePage.tone(item.group)}`, 'aria-hidden': 'true' }),
      W.paneSession(sessionLabel, ProblemsEvidencePage.clock(item.time))))

    const rule = EvidenceModel.rule(ctx, item.ruleId)
    if (rule) {
      pane.appendChild(Dom.el('h4', { class: 'tm-evidence-h' }, W.paneRule))
      pane.appendChild(Dom.el('div', { class: 'tm-evidence-rule-block' },
        Dom.el('span', { class: 'tm-mono tm-evidence-rule-id' }, rule.id),
        Dom.el('p', { class: 'tm-muted' }, rule.checks),
        rule.example ? Dom.el('p', { class: 'tm-mono tm-muted' }, rule.example) : ''))
    }

    pane.appendChild(Dom.el('h4', { class: 'tm-evidence-h' }, W.paneEvent))
    pane.appendChild(Dom.el('dl', { class: 'tm-evidence-kv tm-mono' },
      Dom.el('dt', {}, 'tool'), Dom.el('dd', {}, item.tool),
      Dom.el('dt', {}, 'target'), Dom.el('dd', {}, item.target),
      Dom.el('dt', {}, 'reason'), Dom.el('dd', {}, item.reason),
      Dom.el('dt', {}, 'session'), Dom.el('dd', {}, sessionLabel),
      Dom.el('dt', {}, 'step'), Dom.el('dd', {}, item.stepIndex === null ? '—' : String(item.stepIndex))))

    const same = items.filter((i) => i.ruleId === item.ruleId)
    const sessionsHit = new Set(same.map((i) => i.sessionId).filter(Boolean)).size
    const sessionsAll = new Set(ctx.events.map((e) => e.session_id)).size
    pane.appendChild(Dom.el('h4', { class: 'tm-evidence-h' }, W.paneOften))
    pane.appendChild(Dom.el('p', { class: 'tm-muted' }, W.oftenLine(same.length, sessionsHit, sessionsAll)))

    const mode = ctx.data.failureModes.find((m) => m.id === item.kind)
    const fix = mode?.fixOptions[0]
    if (fix) {
      pane.appendChild(Dom.el('h4', { class: 'tm-evidence-h' }, W.paneHelp))
      pane.appendChild(Dom.el('p', { class: 'tm-muted' }, fix.summary))
    }

    const links: HTMLElement[] = []
    if (mode) links.push(ProblemsEvidencePage.linkRow(W.openPattern(kindLabel), ReportRouter.link('problems', 'causes', mode.id)))
    if (item.eventId) links.push(ProblemsEvidencePage.linkRow(W.seeStep, ReportRouter.link('work', 'event', item.eventId)))
    links.push(ProblemsEvidencePage.linkRow(W.allRules(Conformance.rules(ctx.data.config).length), ReportRouter.link('problems', 'rules')))
    pane.appendChild(Dom.el('div', { class: 'tm-evidence-links' }, ...links))
    return pane
  }

  private static linkRow(label: string, href: string): HTMLElement {
    return Dom.el('p', {}, Dom.el('a', { class: 'tm-btn-link', href }, label))
  }

  private static tone(group: string): string {
    if (group === W.groups.blocked) return 'tm-evidence-dot-bad'
    if (group === W.groups.rework || group === W.groups.loops) return 'tm-evidence-dot-warn'
    return 'tm-evidence-dot-neutral'
  }

  private static clock(ts: number): string {
    return new Date(ts).toISOString().slice(11, 19)
  }

  /** S1, S2 ... in the order sessions first appear, as on the Findings page (sessionShortLabels there is private). */
  private static sessionShortLabels(ctx: PageContext): Map<string, string> {
    const order = new Map<string, number>()
    for (const e of [...ctx.events].sort((a, b) => a.ts - b.ts)) {
      if (!order.has(e.session_id)) order.set(e.session_id, order.size + 1)
    }
    return new Map([...order].map(([id, n]) => [id, `S${n}`]))
  }
}
