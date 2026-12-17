import { Dom } from './dom'
import { FindingContext, type Step } from './finding-context'
import { FindingWords } from './finding-words'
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

const NON_SOFTDEV = 'Non-SoftDev log: rework, stage deviation and context break are not shown.'
const PAGE = 25
const CAP = 200
const EVIDENCE_SHOWN = 4
const STEPS_SHOWN = 5
/** steps named in the list, before "and more" */
const STEPS_SAID = 3
const MEANS: Record<FlagKind, string> = {
  rework: 'a stage was left and entered again',
  loop: 'the same step ran several times in a row',
  high_cost: 'much time or many tokens with no change or commit to show',
  deviation: 'a stage was skipped or taken out of order',
  context_break: 'the conversation lost or handed over its context',
  user_wait: 'the work stood still until you answered',
  idle_wait: 'nothing happened for a long while',
  drift: 'the work wandered: a test was changed after it failed, or many steps went by with no edit, commit or passing test',
  handoff_gap: 'the work after a handoff or agent return failed, was corrected, or read the same files again',
}
const WAITS: FlagKind[] = ['idle_wait', 'user_wait']
/** problems first, worst sort first; time away is not one and goes last */
const ORDER: FlagKind[] = ['rework', 'loop', 'handoff_gap', 'drift', 'high_cost', 'deviation', 'context_break', 'user_wait', 'idle_wait']
const STAGES_ONLY: FlagKind[] = ['rework', 'deviation', 'context_break']
const COLOURS: Record<FlagKind, string> = {
  rework: '#c8432b',
  loop: '#c8432b',
  idle_wait: '#b3841f',
  user_wait: '#b3841f',
  high_cost: '#b3841f',
  context_break: '#7a6f63',
  deviation: '#6f8240',
  drift: '#4f6d8f',
  handoff_gap: '#8a5a7a',
}
const LABELS: Record<FlagKind, string> = {
  rework: 'Rework',
  loop: 'Loop',
  idle_wait: 'Idle wait',
  user_wait: 'User wait',
  high_cost: 'High cost',
  context_break: 'Context break',
  deviation: 'Deviation',
  drift: 'Off track',
  handoff_gap: 'Rough handoff',
}

export class FlagsView {
  private context!: FindingContext

  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    const softdev = FlagsView.hasStages(events)
    if (!softdev) into.appendChild(Dom.el('p', { class: 'notice' }, NON_SOFTDEV))
    const flags = FlagsView.findings(events, this.data.config)
      .filter((f) => softdev || !FlagsView.needsStages(f.kind))
      .sort((a, b) => Number(WAITS.includes(a.kind)) - Number(WAITS.includes(b.kind)) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.measure - a.measure)
    if (flags.length === 0) into.appendChild(Dom.el('p', { class: 'empty' }, 'No findings.'))
    else {
      const kinds = ORDER.filter((k) => flags.some((f) => f.kind === k))
      const kind = this.state.findingKind !== null && kinds.includes(this.state.findingKind) ? this.state.findingKind : null
      if (kinds.length > 1) into.appendChild(this.kinds(into, flags, kinds, kind))
      into.appendChild(this.board(events, kind === null ? flags : flags.filter((f) => f.kind === kind), kind))
    }
  }

  private kinds(into: HTMLElement, flags: Flag[], kinds: FlagKind[], shown: FlagKind | null): HTMLElement {
    const chip = (kind: FlagKind | null, label: string, n: number): HTMLElement => {
      const el = Dom.el('button', { type: 'button', class: kind === shown ? 'chip on' : 'chip', 'data-control': `kind:${kind ?? 'all'}` }, `${label} `, Dom.el('span', { class: 'chip-count' }, String(n)))
      el.addEventListener('click', () => {
        this.state.findingKind = kind
        this.state.selectedFinding = null
        this.render(into)
      })
      return el
    }
    return Dom.el('div', { class: 'chips finding-kinds' }, chip(null, 'All', flags.length), ...kinds.map((k) => chip(k, LABELS[k], flags.filter((f) => f.kind === k).length)))
  }

  static hasStages(events: ProcessEvent[]): boolean {
    return events.some((e) => e.event_type === 'stage_move')
  }

  /** findings that mean nothing in a log that never recorded a stage */
  static needsStages(kind: FlagKind): boolean {
    return STAGES_ONLY.includes(kind)
  }

  /** what each event was, for the hover text of a link to it */
  static says(events: ProcessEvent[]): Map<string, string> {
    return new Map(events.map((e) => {
      const what = e.intent || [e.raw_tool, e.command_head, e.command_sub].filter(Boolean).join(' ')
      return [e.id, `${Format.step(e.event_type)}${what ? `: ${what}` : ''}`]
    }))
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
  static evidence(ids: string[], positions: Map<string, number>, said?: Map<string, string>): HTMLElement {
    const link = (id: string): HTMLElement => Dom.el('a', { class: 'link', href: Router.link('event', id), ...(said?.has(id) ? { title: said.get(id)! } : {}) }, `event ${positions.get(id) ?? '?'}`)
    const links = ids.slice(0, EVIDENCE_SHOWN).map(link)
    const box = Dom.el('span', { class: 'evidence' }, ...links)
    if (ids.length > EVIDENCE_SHOWN) {
      const more = Dom.el('button', { type: 'button', class: 'evidence-more' }, `+${ids.length - EVIDENCE_SHOWN} more`)
      more.addEventListener('click', (e) => {
        e.stopPropagation()
        box.removeChild(more)
        for (const id of ids.slice(EVIDENCE_SHOWN)) box.appendChild(link(id))
      })
      box.appendChild(more)
    }
    return box
  }

  static measure(f: Flag): string {
    // a break in context is a thing that happened, not an amount
    if (f.kind === 'context_break') return 'once'
    if (f.kind === 'drift') return `${f.measure} ${f.label === 'stall' ? 'steps' : 'step'}`
    if (f.kind === 'handoff_gap') return `${f.measure} ${f.measure === 1 ? 'event' : 'events'}`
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
  private board(events: ProcessEvent[], flags: Flag[], kind: FlagKind | null): HTMLElement {
    const ms = FlagsView.flaggedMs(flags)
    const tokens = flags.filter((f) => f.unit === 'tokens').reduce((sum, f) => sum + f.measure, 0)
    // one kind on its own has either time or tokens, and "0ms" beside it reads as a fault
    const one = this.state.findingKind !== null
    const amounts = [!one || ms > 0 ? `${Format.duration(ms)} of flagged time` : '', !one || tokens > 0 ? Format.tokens(tokens) : ''].filter(Boolean)
    const summary = Dom.el('p', { class: 'summary' }, `${flags.length} ${flags.length === 1 ? 'finding' : 'findings'}${amounts.length ? ` · about ${amounts.join(' and ')}` : ''}`)
    let selected = flags.find((f) => f.id === this.state.selectedFinding) ?? flags[0]
    this.context = new FindingContext(this.data.log ?? this.data.events, ActivityMapper.shared(this.data.config.mapping), this.data.sessionNames)
    const meaning = kind === null ? 'Each finding names the task it happened in.' : `${LABELS[kind]}: ${MEANS[kind]}.`
    const list = Dom.el('div', { class: 'findings' })
    let shown = PAGE
    // choosing a finding swaps the pane beside the list, so the list keeps its place
    const side = Dom.el('div', { class: 'finding-side' })
    const choose = (f: Flag): void => {
      selected = f
      this.state.set({ selectedFinding: f.id })
      Dom.clear(side)
      side.appendChild(this.detail(f, proposals))
      for (const [id, node] of blocks) node.setAttribute('class', id === f.id ? 'finding-block selected' : 'finding-block')
      // in a narrow window the detail sits under the list, out of sight
      if (typeof matchMedia === 'function' && matchMedia('(max-width: 1100px)').matches) side.scrollIntoView?.({ block: 'start' })
    }
    const blocks = new Map<string, HTMLElement>()
    const draw = (): void => {
      Dom.clear(list)
      blocks.clear()
      for (const f of flags.slice(0, Math.min(shown, CAP))) {
        const node = this.block(f, f.id === selected.id, choose)
        blocks.set(f.id, node)
        list.appendChild(node)
      }
      if (shown < Math.min(flags.length, CAP)) {
        const more = Dom.el('span', { class: 'link' }, 'Show more')
        more.addEventListener('click', () => {
          shown += PAGE
          draw()
        })
        list.appendChild(more)
      }
    }
    const proposals = ProposalMaker.make(flags, events, ProposalsView.dismissed(this.data.dismissed), this.data.config)
    side.appendChild(this.detail(selected, proposals))
    draw()
    return Dom.el('div', { class: 'board' },
      Dom.el('div', { class: 'board-head' }, summary, Dom.el('span', { class: 'sort' }, 'Problems first, then time away')),
      Dom.el('p', { class: 'muted-note finding-meaning' }, meaning),
      Dom.el('div', { class: 'board-body' }, list, side))
  }

  private block(f: Flag, selected: boolean, choose: (f: Flag) => void): HTMLElement {
    const colour = FlagsView.colour(f.kind)
    const c = this.context.of(f)
    const where = [c.session, `${c.day} ${c.time}`, c.prompt && `“${c.prompt}”`].filter(Boolean).join(' · ')
    const said = c.steps.slice(0, STEPS_SAID).map((x) => (x.outcome ? `${x.verb}, ${x.outcome}` : x.verb)).join(' → ')
    const node = Dom.el('div', { class: selected ? 'finding-block selected' : 'finding-block' },
      Dom.el('span', { class: 'kind', style: `color: ${colour}` }, Dom.el('span', { class: 'dot', style: `background: ${colour}` }), FlagsView.kindLabel(f.kind)),
      Dom.el('span', { class: 'finding-title' }, FindingWords.of(f)),
      Dom.el('span', { class: 'finding-where' }, c.others ? `${where} and ${c.others} more task${c.others === 1 ? '' : 's'}` : where),
      Dom.el('span', { class: 'finding-say' }, `${said}${c.steps.length > STEPS_SAID ? ' …' : ''} · ${FlagsView.measure(f)}`),
      Dom.el('span', { class: 'chevron' }, '›'))
    node.addEventListener('click', () => choose(f))
    return node
  }

  private detail(f: Flag, proposals: Proposal[]): HTMLElement {
    const p = FlagsView.proposalFor(f, proposals)
    const c = this.context.of(f)
    const body: (Node | string)[] = [
      Dom.el('h3', { class: 'detail-title' }, FindingWords.of(f)),
      Dom.el('p', { class: 'finding-task' }, c.prompt ? `Task: “${c.prompt}”` : 'Task with no prompt recorded'),
      ...(c.promptId ? [Dom.el('a', { class: 'link', href: Router.link('event', c.promptId) }, `${c.session} · ${c.day} · open the task ›`)] : []),
      Dom.el('p', { class: 'finding-measure' }, `Measured in this run: ${FlagsView.measure(f)}`),
      Dom.el('p', { class: 'finding-events muted-note' }, FlagsView.evidence(f.evidence, FlagsView.positions(this.data.log ?? this.data.events))),
      Dom.el('p', { class: 'muted' }, 'What happened'),
      FlagsView.steps(c.steps),
      // the heading belongs to the proposal under it, not to the finding
      Dom.el('p', { class: 'proposal-head' }, 'Proposed guardrail'),
    ]
    if (p === undefined) body.push(Dom.el('p', { class: 'muted' }, 'No proposal for this finding.'))
    else body.push(ProposalsView.pane(p, () => this.state.set({}), this.data.apply))
    return Dom.el('div', { class: 'finding-detail' }, ...body)
  }

  private static steps(steps: Step[]): HTMLElement {
    const row = (x: Step): HTMLElement => Dom.el('a', { class: 'step', href: Router.link('event', x.id) },
      Dom.el('span', { class: 'step-time' }, x.time), Dom.el('span', { class: 'step-verb' }, x.verb), Dom.el('span', { class: 'step-detail' }, x.detail), Dom.el('span', { class: `step-outcome ${x.outcome}` }, x.outcome))
    const box = Dom.el('div', { class: 'steps' }, ...steps.slice(0, STEPS_SHOWN).map(row))
    const rest = steps.length - STEPS_SHOWN
    if (rest > 0) {
      const more = Dom.el('button', { type: 'button', class: 'link steps-more' }, `${rest} more step${rest === 1 ? '' : 's'}`)
      more.addEventListener('click', () => {
        box.removeChild(more)
        for (const x of steps.slice(STEPS_SHOWN)) box.appendChild(row(x))
      })
      box.appendChild(more)
    }
    return box
  }
}
