import { Conformance, type RuleResult } from '../../../hooks/process/conformance/conformance'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import type { FailureModeSummary } from '../report-data'
import { ChecksView } from '../../viewer/client/checks-view'
import { Dom } from '../../viewer/client/dom'
import { EvidenceModel, type EvidenceItem } from './evidence-model'
import { EvidencePanels } from './evidence-panels'
import { MistakeStory } from './mistakes/mistake-story'
import { PrimaryFix } from './mistakes/primary-fix'
import type { PageContext } from './page-registry'
import { ProblemsRulesPage } from './problems-rules-page'
import { ReportRouter } from './report-router'
import { SessionLabels } from './session-labels'
import { EmptyState } from './ui/empty-state'
import { SidePanel } from './ui/side-panel'
import { NextLink } from './ui/next-link'
import { BrowsePage } from './ui/templates/browse-page'
import { CappedRows } from './ui/templates/capped-rows'
import { NumberRow } from './ui/templates/number-row'
import type { BrowseGroup, StoryItem } from './ui/templates/template-types'
import { EVIDENCE_V093_WORDS } from './words/evidence-v093-words'
import { MISTAKE_WORDS } from './words/mistake-words'
import { PROBLEMS_WORDS } from './words/problems-words'

const W = EVIDENCE_V093_WORDS
const RULE = 'rule:'
/** rows of a group before "Show the other n", as board 4 draws it */
const ROWS_SHOWN = 5

/** One kind of problem: its findings, newest first. */
interface Kind {
  label: string
  tag: string
  tone: StoryItem['tone']
  items: EvidenceItem[]
}

/** Troubleshoot · Evidence: every finding by kind of problem, and the rules, on the browse template. */
export class ProblemsEvidencePage {
  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)

    const items = EvidenceModel.items(ctx)
    const rules = Conformance.of(ctx.events, ctx.data.config)
    const next = NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'files'))
    const broken = rules.filter((r) => r.broken.length > 0).map((r) => r.name)
    // nothing flagged says so above the page; the rules, the guards and the audit stay below it
    if (items.length === 0) {
      const body = broken.length > 0 ? W.emptyBodyBroken : W.emptyBody
      host.appendChild(EmptyState.render({ title: W.emptyTitle, body: body(ctx.events.length) }))
    }

    const kinds = ProblemsEvidencePage.kinds(items)
    const sessions = SessionLabels.of(ctx.events, (n) => `S${n}`)
    const byId = new Map(items.map((i) => [i.id, i]))
    const groups: BrowseGroup[] = kinds.map((k) => ({
      tag: k.tag,
      tone: k.tone,
      items: k.items.map((i) => ({ id: i.id, title: ProblemsEvidencePage.rowTitle(i), meta: ProblemsEvidencePage.clock(i.time), tone: k.tone })),
    }))
    if (rules.length > 0) {
      groups.push({
        tag: W.rulesTag,
        tone: 'accent',
        items: rules.map((r) => ({ id: RULE + r.id, title: r.name, meta: W.ruleMeta(r.held, r.applies), tone: 'accent' })),
      })
    }

    // the mistake ids come from the stories, so a link never names a story that is not there
    const stories = new Set(MistakeStory.build(ctx.data, ctx.data.harness ?? null).map((m) => m.id))
    BrowsePage.render(host, {
      initial: ROWS_SHOWN,
      answer: {
        question: W.question,
        answer: kinds.length > 0
          ? W.answer(items.length, kinds[0].items.length, W.inAnswer[kinds[0].label] ?? kinds[0].label.toLowerCase())
          : broken.length > 0 ? W.answerBroken(broken) : ChecksView.sentence(rules),
        numbers: [],
        hero: kinds.length > 0 ? ProblemsEvidencePage.bar(kinds, items.length) : undefined,
        more: { id: 'how', title: W.howTitle, body: () => EvidencePanels.rules(ctx, items, ProblemsEvidencePage.checked(kinds), rules) },
        next: [next],
      },
      groups,
      selectedId: ProblemsEvidencePage.selected(ctx, kinds, rules),
      renderDetail: (id) => {
        const item = byId.get(id)
        return item
          ? ProblemsEvidencePage.finding(ctx, item, items, sessions, stories)
          : ProblemsEvidencePage.rule(rules.find((r) => RULE + r.id === id)!)
      },
      linkFor: (id) => ReportRouter.link('problems', 'evidence', undefined, { item: id }),
    })
  }

  private static kinds(items: EvidenceItem[]): Kind[] {
    return EvidenceModel.groups(items).slice(1)
      .sort((a, b) => b.count - a.count)
      .map(({ label }) => ({
        label,
        tag: W.tags[label] ?? label,
        tone: ProblemsEvidencePage.tone(label),
        items: items.filter((i) => i.group === label),
      }))
  }

  private static tone(label: string): StoryItem['tone'] {
    if (label === 'Deviation') return 'node'
    if (label === W.groups.loops) return 'bad'
    if (label === W.groups.rework) return 'warn'
    return label === W.groups.blocked ? 'accent' : 'plain'
  }

  /** `?item=` picks a row; else `?tag=` picks the first of its group, so that the group opens. */
  private static selected(ctx: PageContext, kinds: Kind[], rules: RuleResult[]): string | null {
    const { item, tag } = ctx.route.query ?? {}
    if (item) return item
    if (tag === 'rules') {
      const named = rules.find((r) => r.id === ctx.route.id) ?? rules[0]
      return named ? RULE + named.id : null
    }
    if (!tag) return null
    const holding = (test: (i: EvidenceItem) => boolean): Kind | undefined => kinds.find((k) => k.items.some(test))
    // the old Findings page named two filters that are not kinds of their own
    const found = tag === 'friction' ? holding((i) => i.group === W.groups.blocked)
      : tag === 'off_track' ? holding((i) => i.kind === 'drift') ?? holding((i) => i.kind === 'deviation')
        : holding((i) => i.kind === tag)
    return found?.items[0].id ?? null
  }

  private static bar(kinds: Kind[], total: number): HTMLElement {
    return Dom.el('div', { class: 'tm-evd-bar', role: 'group', 'aria-label': W.barLabel }, ...kinds.map((kind, i) => {
      const hint = W.barHint(kind.tag, kind.items.length, total)
      const tip = Dom.el('span', { class: i * 2 < kinds.length ? 'tm-hint' : 'tm-hint end', hidden: '' }, hint)
      const seg = Dom.el('a', {
        class: `tm-evd-seg tm-evd-${kind.tone}`,
        style: `flex-grow:${kind.items.length}`,
        href: ReportRouter.link('problems', 'evidence', undefined, { tag: kind.items[0].kind }),
        'aria-label': hint,
      }, tip)
      for (const [on, off] of [['mouseenter', 'mouseleave'], ['focus', 'blur']]) {
        seg.addEventListener(on, () => tip.removeAttribute('hidden'))
        seg.addEventListener(off, () => tip.setAttribute('hidden', ''))
      }
      return seg
    }))
  }

  private static finding(ctx: PageContext, item: EvidenceItem, items: EvidenceItem[], sessions: Map<string, string>, stories: Set<string>): HTMLElement {
    const mode = ProblemsEvidencePage.mode(ctx, item)
    const session = sessions.get(item.sessionId) ?? W.notRecorded
    const same = items.filter((i) => i.ruleId === item.ruleId)
    const hit = new Set(same.map((i) => i.sessionId).filter(Boolean)).size
    const [from, to] = item.label.split(' -> ')
    const deviation = item.kind === 'deviation'
    const friction = item.label === ''
    const title = deviation ? W.skipped(from, to) : friction ? EvidenceModel.kindLabel(item.kind) : item.reason
    const rows: Array<[string, string]> = [
      ['tool', item.tool],
      ['target', deviation ? W.order(from, to) : item.target],
      // a finding's reason is its heading; a failed call's is what went wrong
      ...(friction ? [['reason', item.reason] as [string, string]] : []),
      ['session', session],
      ['step', item.stepIndex === null ? W.notRecorded : String(item.stepIndex)],
    ]
    const checks = EvidenceModel.checks(item.ruleId)

    return Dom.el('article', { class: 'tm-evd', 'data-item-id': item.id },
      Dom.el('h3', { class: 'tm-evd-title tm-wrap' }, title),
      Dom.el('p', { class: 'tm-evd-sub' }, W.sessionLine(session, ProblemsEvidencePage.clock(item.time))),
      NumberRow.render([
        { value: same.length.toLocaleString('en-US'), label: W.times(same.length), hint: W.timesHint },
        { value: W.sessionsValue(hit, new Set(ctx.events.map((e) => e.session_id)).size), label: W.sessions, hint: W.sessionsHint },
      ]),
      ...(checks ? [Dom.el('section', {}, Dom.el('h4', {}, W.paneRule), Dom.el('p', {}, checks))] : []),
      Dom.el('h4', {}, W.paneEvent),
      Dom.el('dl', { class: 'tm-evd-kv' }, ...rows.flatMap(([k, v]) => [Dom.el('dt', {}, k), Dom.el('dd', {}, v)])),
      Dom.el('div', { class: 'tm-evd-link' },
        ...(item.eventId
          ? [Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'event', item.eventId) }, W.seeStep)]
          : []),
        ...(mode && stories.has(mode.id)
          ? [Dom.el('p', { class: 'tm-evd-help' }, Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'mistakes', mode.id) }, W.openStory))]
          : [])),
      Dom.el('p', { class: 'tm-evd-more' }, SidePanel.trigger('finding', W.moreFinding, () => ({
        title: W.findingTitle,
        body: EvidencePanels.finding(ctx, item, ProblemsEvidencePage.help(mode)),
      }))))
  }

  /** the fix that leads on Mistakes; one that is not built yet says so */
  private static help(mode: FailureModeSummary | undefined): string | undefined {
    const fix = PrimaryFix.of(mode?.fixOptions ?? [])
    return fix?.planned ? MISTAKE_WORDS.planned(fix.summary) : fix?.summary
  }

  private static rule(rule: RuleResult): HTMLElement {
    const checks = PROBLEMS_WORDS.rules.appliesTo[rule.id]
    const list = Dom.el('div', { class: 'tm-evd-breaches' })
    if (rule.broken.length === 0) {
      list.appendChild(Dom.el('p', { class: 'tm-muted' }, rule.applies === 0 ? W.ruleNoTask : W.ruleNoBreach))
    } else {
      CappedRows.fill({
        into: list,
        count: rule.broken.length,
        selected: -1,
        row: (i) => ProblemsRulesPage.renderBreach(rule.broken[i]),
        limits: new Map(),
        key: rule.id,
      })
    }
    const measured = rule.applies > 0
    return Dom.el('article', { class: 'tm-evd', 'data-item-id': RULE + rule.id },
      Dom.el('h3', { class: 'tm-evd-title tm-wrap' }, rule.name),
      Dom.el('p', { class: 'tm-evd-sub' }, rule.builtIn ? PROBLEMS_WORDS.rules.builtIn : PROBLEMS_WORDS.rules.custom),
      NumberRow.render([
        { value: rule.broken.length.toLocaleString('en-US'), label: W.ruleBroken(rule.broken.length), hint: W.ruleBrokenHint, missing: !measured },
        { value: W.sessionsValue(rule.held, rule.applies), label: W.ruleHeld, hint: W.ruleHeldHint, missing: !measured },
      ]),
      ...(checks ? [Dom.el('section', {}, Dom.el('h4', {}, W.ruleChecks), Dom.el('p', {}, checks))] : []),
      Dom.el('h4', {}, W.ruleTasks),
      list)
  }

  /** each kind found, named as the list names it; a failed call keeps its own name */
  private static checked(kinds: Kind[]): Map<string, string> {
    return new Map(kinds.flatMap((k) => k.items.map((i): [string, string] => [i.ruleId, i.label === '' ? EvidenceModel.kindLabel(i.kind) : k.tag])))
  }

  /**
   * The mistake whose story this finding belongs to. A failed call goes by its step first
   * (a tool error may be counted as a syntax error), else by its kind.
   */
  private static mode(ctx: PageContext, item: EvidenceItem): FailureModeSummary | undefined {
    const call = FailureEcho.callId(item.eventId)
    const byStep = item.label === ''
      ? ctx.data.failureModes.find((m) => (m.stepIds ?? []).some((id) => FailureEcho.callId(id) === call))
      : undefined
    return byStep ?? ctx.data.failureModes.find((m) => m.id === item.kind)
  }

  private static rowTitle(item: EvidenceItem): string {
    if (item.kind === 'deviation') {
      const [from, to] = item.label.split(' -> ')
      return W.order(from, to)
    }
    return item.label === '' ? `${item.tool} ${item.target}` : item.reason
  }

  private static clock(ts: number): string {
    return new Date(ts).toISOString().slice(11, 19)
  }
}
