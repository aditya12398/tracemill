import { Dom } from './dom'
import { GraphView, type ViewerData } from './graph-view'
import { Router } from './router'
import type { ViewState } from './state'
import { ActivityMapper, type Activity } from '../../../hooks/process/activity-map'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { TraceBuilder, type Trace } from '../../../hooks/process/analysis/trace-builder'
import type { ProcessEvent } from '../../../hooks/process/event'

const SEP = ' › '
const TIMELINE_MAX = 25
const TYPE_LABEL: Record<ProcessEvent['event_type'], string> = {
  tool_call: 'Tool call',
  stage_move: 'Stage',
  decision: 'Decision',
  user_prompt: 'Prompt',
  context_loss: 'Context loss',
  friction: 'Friction',
  commit: 'Commit',
  agent_spawn: 'Agent spawn',
  agent_return: 'Agent return',
  session_start: 'Session start',
  session_end: 'Session end',
  model_turn: 'Model turn',
}

export class EventDetailView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement, eventId: string): void {
    Dom.clear(into)
    const e = this.data.events.find((x) => x.id === eventId)
    if (e === undefined) {
      into.appendChild(Dom.el('p', { class: 'empty' }, 'Event not found.'))
      return
    }
    const activity = new ActivityMapper(this.data.config.mapping).map(e)
    const trace = TraceBuilder.build(this.data.events, 'task').find((t) => t.events.some((x) => x.id === e.id))
    const session = this.data.sessionNames?.[e.session_id]
    into.appendChild(this.crumbs(e, activity, session))
    into.appendChild(this.subheader(e, trace))
    into.appendChild(Dom.el('div', { class: 'event-body' },
      EventDetailView.timeline(this.data, e, trace),
      Dom.el('div', { class: 'detail' }, ...EventDetailView.groups(e, session))))
  }

  /** The events drawn in one graph node: "Graph › <node>", then one row per event linking to its detail. */
  renderNode(into: HTMLElement, node: string, events: ProcessEvent[]): void {
    Dom.clear(into)
    into.appendChild(Dom.el('nav', { class: 'crumbs' }, Dom.el('a', { class: 'link', href: Router.link('graph') }, 'Graph'), Dom.el('span', { class: 'sep' }, SEP), GraphView.words(node)))
    into.appendChild(Dom.el('h2', {}, GraphView.words(node)))
    if (events.length === 0) {
      into.appendChild(Dom.el('p', { class: 'empty' }, 'No events in this node.'))
      return
    }
    into.appendChild(Dom.el('div', { class: 'detail-list' }, ...events.map((e) => EventDetailView.eventRow(e))))
  }

  private static eventRow(e: ProcessEvent): HTMLElement {
    const tool = e.command_head === '' ? e.raw_tool : `${e.raw_tool} ${e.command_head}`
    return Dom.el('div', { class: 'row' },
      Dom.el('span', { class: 'num muted' }, new Date(e.ts).toISOString().slice(0, 19).replace('T', ' ')),
      Dom.el('a', { class: 'link', href: Router.link('event', e.id), title: tool }, e.intent || tool),
      Dom.el('span', { class: 'num' }, e.outcome.status === 'unknown' ? '' : e.outcome.status))
  }

  /** "Task: <name> · <shown> of <total> events shown", the event time, its type, and Previous / Next */
  private subheader(e: ProcessEvent, trace: Trace | undefined): HTMLElement {
    const total = trace ? trace.events.length : 1
    const shown = EventDetailView.window(e, trace).length
    const links: HTMLElement[] = []
    const at = trace ? trace.events.findIndex((x) => x.id === e.id) : -1
    if (trace && at > 0) links.push(EventDetailView.link('Previous event', trace.events[at - 1].id))
    if (trace && at >= 0 && at < trace.events.length - 1) links.push(EventDetailView.link('Next event', trace.events[at + 1].id))
    return Dom.el('div', { class: 'subheader' },
      Dom.el('span', { class: 'bold' }, `Task: ${e.task_id} · ${shown} of ${total} events shown`),
      Dom.el('span', { class: 'event-time' }, `Event ${new Date(e.ts).toISOString().slice(11, 19)}`),
      Dom.el('span', { class: 'tag' }, TYPE_LABEL[e.event_type]),
      Dom.el('span', { class: 'neighbours' }, ...links))
  }

  /** at most 25 events of the trace, centred on the selected one */
  private static window(e: ProcessEvent, trace: Trace | undefined): ProcessEvent[] {
    const events = trace ? trace.events : [e]
    const at = Math.max(0, events.findIndex((x) => x.id === e.id))
    const start = Math.min(Math.max(0, at - Math.floor(TIMELINE_MAX / 2)), Math.max(0, events.length - TIMELINE_MAX))
    return events.slice(start, start + TIMELINE_MAX)
  }

  private static timeline(data: ViewerData, selected: ProcessEvent, trace: Trace | undefined): HTMLElement {
    const mapper = new ActivityMapper(data.config.mapping)
    const rows = EventDetailView.window(selected, trace).map((x) => {
      const a = mapper.map(x)
      const current = x.id === selected.id
      const tool = x.raw_tool || a.step
      const short = tool.startsWith('mcp__') ? tool.split('__').at(-1) ?? tool : tool
      return Dom.el('a', { class: current ? 'tl-row selected' : 'tl-row', href: Router.link('event', x.id) },
        Dom.el('span', { class: 'tl-time' }, new Date(x.ts).toISOString().slice(11, 19)),
        Dom.el('span', { class: 'tl-type', style: `color: ${EventDetailView.typeColour(x)}`, title: `${TYPE_LABEL[x.event_type]} · ${tool}` }, `${TYPE_LABEL[x.event_type]} · ${short}`),
        Dom.el('span', { class: 'tl-content' }, x.intent === '' ? a.step : x.intent),
        Dom.el('span', { class: `tl-outcome ${x.outcome.status}` }, x.outcome.status))
    })
    return Dom.el('div', { class: 'timeline' }, ...rows)
  }

  private static typeColour(e: ProcessEvent): string {
    if (e.event_type === 'user_prompt' && e.prompt_tag === 'correction') return '#c8432b'
    if (e.event_type === 'decision' || e.event_type === 'user_prompt') return '#2f4b6e'
    if (e.event_type === 'friction') return '#b3841f'
    if (e.event_type === 'commit') return '#6f8240'
    return '#2d2926'
  }

  private static groups(e: ProcessEvent, session: string | undefined): HTMLElement[] {
    return [
      EventDetailView.section('When and where', EventDetailView.whenRows(e, session)),
      EventDetailView.section('Who', EventDetailView.whoRows(e)),
      EventDetailView.section('What', EventDetailView.whatRows(e)),
    ]
  }

  private static section(title: string, rows: (HTMLElement | null)[]): HTMLElement {
    return Dom.el('section', { class: 'section' }, Dom.el('h2', {}, title), ...rows.filter((r): r is HTMLElement => r !== null))
  }

  private static whenRows(e: ProcessEvent, session: string | undefined): (HTMLElement | null)[] {
    return [
      EventDetailView.row('Time', new Date(e.ts).toISOString(), true),
      EventDetailView.row('Run', e.run_id),
      EventDetailView.row('Session', session ?? e.session_id, session === undefined),
      EventDetailView.row('Session id', session === undefined ? '' : e.session_id, true),
      EventDetailView.row('Task', e.task_id),
      EventDetailView.row('Case', e.case),
      EventDetailView.row('Stage', e.stage),
      EventDetailView.row('Event type', e.event_type),
      EventDetailView.row('Source', e.source),
      EventDetailView.row('Approximate', e.approximate ? 'yes' : 'no'),
      EventDetailView.row('Schema version', String(e.v), true),
    ]
  }

  private static whoRows(e: ProcessEvent): (HTMLElement | null)[] {
    return [
      EventDetailView.row('Actor kind', e.actor.kind),
      EventDetailView.row('Agent id', e.actor.agent_id ?? e.agent_id ?? '', true),
      EventDetailView.row('Agent type', e.actor.agent_type ?? ''),
      EventDetailView.row('Model', e.actor.model ?? ''),
      EventDetailView.row('Agent task', e.agent_task ?? ''),
      EventDetailView.row('Agent calls', e.agent_calls === undefined ? '' : String(e.agent_calls), true),
      EventDetailView.row('Agent span', e.agent_span_ms === undefined ? '' : `${Math.round(e.agent_span_ms)} ms`, true),
    ]
  }

  private static whatRows(e: ProcessEvent): (HTMLElement | null)[] {
    const d = e.decision
    const t = e.tokens
    return [
      EventDetailView.row('Raw tool', e.raw_tool),
      EventDetailView.row('Command head', e.command_head),
      EventDetailView.row('Command sub', e.command_sub),
      EventDetailView.pathsRow('File paths', e.file_paths),
      EventDetailView.row('Intent', e.intent),
      EventDetailView.row('Status', e.outcome.status),
      EventDetailView.row('Tests passed', e.outcome.tests_passed === undefined ? '' : String(e.outcome.tests_passed), true),
      EventDetailView.row('Tests failed', e.outcome.tests_failed === undefined ? '' : String(e.outcome.tests_failed), true),
      EventDetailView.row('Input tokens', EventDetailView.count(t.input), true),
      EventDetailView.row('Output tokens', EventDetailView.count(t.output), true),
      EventDetailView.row('Cache read', EventDetailView.count(t.cache_read), true),
      EventDetailView.row('Cache write', EventDetailView.count(t.cache_write), true),
      EventDetailView.row('Duration', e.duration_ms > 0 ? `${Math.round(e.duration_ms)} ms` : '', true),
      EventDetailView.row('Commit sha', e.commit_sha, true),
      EventDetailView.row('Decision question', d?.question ?? ''),
      EventDetailView.row('Options', d ? d.options.join(', ') : ''),
      EventDetailView.row('Choice', d?.choice ?? ''),
      EventDetailView.row('Prompt tag', e.prompt_tag ?? ''),
      EventDetailView.row('Context loss kind', e.context_loss_kind ?? ''),
      EventDetailView.row('Friction kind', e.friction_kind ?? ''),
      EventDetailView.parentRow(e.parent_event_id),
    ]
  }

  /** run, session, task, activity and step, each leading to what it names */
  private crumbs(e: ProcessEvent, a: Activity, session: string | undefined): HTMLElement {
    const show = (): void => {
      this.state.selected = a.group
    }
    const crumbs: [string, string, () => void][] = [
      [e.run_id, 'overview', () => {}],
      [session ?? e.session_id, 'timeline', () => {
        this.state.sessions = [e.session_id]
      }],
      [e.task_id, 'timeline', () => {
        this.state.openTasks.add(TaskTags.key(e))
        this.state.focusTask = TaskTags.key(e)
      }],
      [a.group, 'graph', show],
      [a.step, 'graph', show],
    ]
    const parts: (Node | string)[] = []
    for (const [name, tab, then] of crumbs.filter(([name]) => name !== '')) {
      if (parts.length) parts.push(Dom.el('span', { class: 'muted' }, SEP))
      const link = Dom.el('a', { class: 'link', href: Router.link(tab) }, name)
      link.addEventListener('click', then)
      parts.push(link)
    }
    return Dom.el('nav', { class: 'crumbs' }, ...parts)
  }

  /** a row is drawn only when it has a value: empty fields are hidden */
  private static row(label: string, value: string, mono = false): HTMLElement | null {
    if (value === '') return null
    return Dom.el('div', { class: 'row' }, Dom.el('span', { class: 'muted' }, label), Dom.el('span', { class: mono ? 'num' : 'value' }, value))
  }

  private static pathsRow(label: string, paths: string[]): HTMLElement | null {
    if (paths.length === 0) return null
    return Dom.el('div', { class: 'row' }, Dom.el('span', { class: 'muted' }, label), Dom.el('span', { class: 'num' }, ...paths.map((p) => Dom.el('div', {}, p))))
  }

  private static parentRow(parent: string | undefined): HTMLElement | null {
    if (parent === undefined || parent === '') return null
    return Dom.el('div', { class: 'row' }, Dom.el('span', { class: 'muted' }, 'Parent event'), Dom.el('span', { class: 'num' }, EventDetailView.link(parent, parent)))
  }

  private static link(text: string, id: string): HTMLElement {
    return Dom.el('a', { class: 'link', href: Router.link('event', id) }, text)
  }

  private static count(n: number): string {
    return n === 0 ? '' : String(n)
  }
}
