import { CostView } from './cost-view'
import { Dom } from './dom'
import { Format } from './format'
import { GraphView, type ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { Router } from './router'
import type { ViewState } from './state'
import type { ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { FlagFinder } from '../../../hooks/process/analysis/flag-finder'
import type { Flag, FlagKind } from '../../../hooks/process/analysis/flags'
import { ProposalMaker, type Proposal } from '../../../hooks/process/analysis/proposals'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'

const NON_SOFTDEV = 'Non-SoftDev log: only loop, idle and cost flags are shown.'
const PAGE = 25
const CAP = 200
const EVIDENCE_SHOWN = 4
const STAGES_ONLY: FlagKind[] = ['rework', 'deviation', 'context_break']
const COLOURS: Record<FlagKind, string> = {
  rework: '#c8432b',
  loop: '#c8432b',
  idle_wait: '#b3841f',
  user_wait: '#b3841f',
  high_cost: '#b3841f',
  context_break: '#7a6f63',
  deviation: '#6f8240',
}
const LABELS: Record<FlagKind, string> = {
  rework: 'Rework',
  loop: 'Loop',
  idle_wait: 'Idle wait',
  user_wait: 'User wait',
  high_cost: 'High cost',
  context_break: 'Context break',
  deviation: 'Deviation',
}

export class FlagsView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    const softdev = events.some((e) => e.event_type === 'stage_move')
    if (!softdev) into.appendChild(Dom.el('p', { class: 'notice' }, NON_SOFTDEV))
    const flags = FlagsView.findings(events, this.data.config)
      .filter((f) => softdev || !STAGES_ONLY.includes(f.kind))
      .sort((a, b) => (b.unit === 'ms' ? b.measure : 0) - (a.unit === 'ms' ? a.measure : 0))
    if (flags.length === 0) into.appendChild(Dom.el('p', { class: 'empty' }, 'No findings.'))
    else into.appendChild(this.board(events, flags))
    new CostView(this.state, this.data).render(into)
  }

  /** red for rework and loops, amber for waits and cost, grey for context breaks, green for deviations (info) */
  static colour(kind: FlagKind): string {
    return COLOURS[kind]
  }

  static kindLabel(kind: FlagKind): string {
    return LABELS[kind]
  }

  static findings(events: ProcessEvent[], config: ProcessConfig): Flag[] {
    return FlagFinder.all({
      traces: [...TraceBuilder.build(events, 'task'), ...TraceBuilder.build(events, 'run')],
      allEvents: events,
      mapper: ActivityMapper.shared(config.mapping),
      config,
    })
  }

  /** 1-based position of each event in the log: the number a reader sees as "event 12" */
  static positions(events: ProcessEvent[]): Map<string, number> {
    return new Map(events.map((e, i): [string, number] => [e.id, i + 1]))
  }

  /** "event 12" links, four at most, then "+N more"; the raw ids stay in the href */
  static evidence(ids: string[], positions: Map<string, number>): HTMLElement {
    const links: HTMLElement[] = ids.slice(0, EVIDENCE_SHOWN).map((id) => Dom.el('a', { class: 'link', href: Router.link('event', id) }, `event ${positions.get(id) ?? '?'}`))
    if (ids.length > EVIDENCE_SHOWN) links.push(Dom.el('span', { class: 'muted' }, `+${ids.length - EVIDENCE_SHOWN} more`))
    return Dom.el('span', { class: 'evidence' }, ...links)
  }

  static measure(f: Flag): string {
    if (f.unit === 'ms') return Format.duration(f.measure)
    if (f.unit === 'tokens') return Format.tokens(f.measure)
    return `${f.measure} ${f.measure === 1 ? 'run' : 'runs'}`
  }

  /** time covered by the timed flags; each ran for `measure` ms up to `at`, and overlaps count once */
  static flaggedMs(flags: Flag[]): number {
    const spans = flags.filter((f) => f.unit === 'ms').map((f) => [f.at - f.measure, f.at]).sort((a, b) => a[0] - b[0])
    let total = 0
    let covered = -Infinity
    for (const [from, to] of spans) {
      if (to <= covered) continue
      total += to - Math.max(from, covered)
      covered = to
    }
    return total
  }

  /** the open proposal built from this flag; sharing an event is not enough */
  static proposalFor(f: Flag, proposals: Proposal[]): Proposal | undefined {
    return proposals.find((p) => p.status === 'open' && p.flagIds.includes(f.id))
  }

  /** "<n> findings · about <time> of flagged time and <tokens>", then the list beside the selected finding's proposal */
  private board(events: ProcessEvent[], flags: Flag[]): HTMLElement {
    const ms = FlagsView.flaggedMs(flags)
    const tokens = flags.filter((f) => f.unit === 'tokens').reduce((sum, f) => sum + f.measure, 0)
    const summary = Dom.el('p', { class: 'summary' }, `${flags.length} findings · about ${Format.duration(ms)} of flagged time and ${Format.tokens(tokens)}`)
    const selected = flags.find((f) => f.id === this.state.selectedFinding) ?? flags[0]
    const positions = FlagsView.positions(this.data.events)
    const list = Dom.el('div', { class: 'findings' })
    let shown = PAGE
    const draw = (): void => {
      Dom.clear(list)
      for (const f of flags.slice(0, Math.min(shown, CAP))) list.appendChild(this.block(f, f.id === selected.id, positions))
      if (shown < Math.min(flags.length, CAP)) {
        const more = Dom.el('span', { class: 'link' }, 'Show more')
        more.addEventListener('click', () => {
          shown += PAGE
          draw()
        })
        list.appendChild(more)
      }
    }
    draw()
    const proposals = ProposalMaker.make(flags, events, ProposalsView.dismissed(this.data.dismissed), this.data.config)
    return Dom.el('div', { class: 'board' },
      Dom.el('div', { class: 'board-head' }, summary, Dom.el('span', { class: 'sort' }, 'Sort by time ▾')),
      Dom.el('div', { class: 'board-body' }, list, this.detail(selected, proposals, positions)))
  }

  private block(f: Flag, selected: boolean, positions: Map<string, number>): HTMLElement {
    const colour = FlagsView.colour(f.kind)
    const node = Dom.el('div', { class: selected ? 'finding-block selected' : 'finding-block' },
      Dom.el('span', { class: 'kind', style: `color: ${colour}` }, Dom.el('span', { class: 'dot', style: `background: ${colour}` }), FlagsView.kindLabel(f.kind)),
      Dom.el('span', { class: 'finding-title' }, Format.flagLabel(f.label)),
      Dom.el('span', { class: 'finding-meta' }, `${FlagsView.measure(f)} · `, FlagsView.evidence(f.evidence, positions)),
      Dom.el('span', { class: 'chevron' }, '›'))
    node.addEventListener('click', () => this.state.set({ selectedFinding: f.id }))
    return node
  }

  private detail(f: Flag, proposals: Proposal[], positions: Map<string, number>): HTMLElement {
    const p = FlagsView.proposalFor(f, proposals)
    const body: (Node | string)[] = [
      Dom.el('p', { class: 'proposal-head' }, 'Proposed guardrail'),
      Dom.el('h3', { class: 'detail-title' }, Format.flagLabel(f.label)),
      Dom.el('p', { class: 'finding-measure' }, `Measured in this run: ${FlagsView.measure(f)}`),
      Dom.el('p', { class: 'muted' }, 'Evidence'),
      FlagsView.evidence(f.evidence, positions),
    ]
    if (p === undefined) body.push(Dom.el('p', { class: 'muted' }, 'No proposal for this finding.'))
    else body.push(ProposalsView.pane(p, () => this.state.set({}), this.data.apply))
    return Dom.el('div', { class: 'finding-detail' }, ...body)
  }
}
