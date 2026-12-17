import { Dom } from './dom'
import { Format } from './format'
import { GraphView, type ViewerData } from './graph-view'
import { Router } from './router'
import { ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { TimeAxis } from './time-axis'

const DASH = '–'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const PAGE = 25
const CAP = 200
const SPAWN_RETURN = new Set<ProcessEvent['event_type']>(['agent_spawn', 'agent_return'])
const RESULT: Record<string, string> = { ok: 'success', fail: 'failure' }
const HEAD = ['Agent task', 'Type', 'Model', 'Span', 'Calls', 'Output', 'New input', 'Cache read', 'Timeline']
const BAR: Record<string, string> = { implementer: '#2f4b6e', verifier: '#6f8240', 'kb-lookup': '#b3841f' }
const BAR_OTHER = '#9a8f80'
const LABEL_COLUMNS = 8

interface Run {
  id: string
  type: string
  task: string
  model: string
  calls: number
  output: number
  input: number
  cacheRead: number
  span: number
  mean: number
  result: string
  start: number
  end: number
}

export class AgentRunsView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const events = this.scoped()
    const runs = AgentRunsView.runs(events)
    if (runs.length === 0) into.appendChild(Dom.el('p', { class: 'empty' }, 'No subagent runs in this view.'))
    else into.appendChild(AgentRunsView.strip(runs, events))
    if (runs.length > 0) into.appendChild(AgentRunsView.table(runs))
    const ids = new Set(runs.map((r) => r.id))
    const gaps = events.filter((e) => e.event_type === 'agent_spawn' && !(e.agent_id && ids.has(e.agent_id)))
    if (gaps.length > 0) {
      into.appendChild(Dom.el('div', { class: 'rule' }))
      into.appendChild(Dom.el('h3', { class: 'muted' }, 'Known gaps'))
      for (const g of gaps) {
        into.appendChild(Dom.el('div', { class: 'gap' },`${g.agent_task || 'Unnamed spawn'} · ${new Date(g.ts).toISOString()}`))
      }
    }
  }

  renderAgent(into: HTMLElement, id: string): void {
    Dom.clear(into)
    const events = this.data.events.filter((e) => e.actor.agent_id === id || e.agent_id === id)
    const run = AgentRunsView.runs(events)[0]
    if (run === undefined) {
      into.appendChild(Dom.el('p', { class: 'empty' }, 'Agent not found.'))
      return
    }
    const state = new ViewState()
    state.set({ level: 'agent_run' })
    const graph = new GraphView(state, { events, config: this.data.config })
    const model = GraphView.model(state, { events, config: this.data.config })
    into.appendChild(Dom.el('a', { class: 'link', href: Router.link('agents') }, 'All agent runs'))
    into.appendChild(Dom.el('h2', {}, run.type))
    into.appendChild(Dom.el('p', { class: 'muted' }, run.task))
    const canvas = Dom.el('section', { class: 'agent-graph' })
    into.appendChild(canvas)
    graph.render(canvas)
    state.on(() => graph.render(canvas))
    const steps = model.graph.nodes.map((n) => Dom.el('li', {}, `${n.label} · ${n.count}`))
    into.appendChild(Dom.el('p', { class: 'muted' }, 'Steps'))
    into.appendChild(Dom.el('ul', { class: 'intents' }, ...steps))
    into.appendChild(Dom.el('p', { class: 'muted' }, 'Events'))
    const mapper = new ActivityMapper(this.data.config.mapping)
    const sorted = TraceBuilder.build(events, 'agent_run')[0]?.events ?? []
    for (const e of sorted) {
      const a = mapper.map(e)
      into.appendChild(Dom.el('a', { class: 'event-row link', href: Router.link('event', e.id) }, `${new Date(e.ts).toISOString()} · ${a.group}/${a.step}`))
    }
  }

  private scoped(): ProcessEvent[] {
    return this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
  }

  private static runs(events: ProcessEvent[]): Run[] {
    const ids = new Set<string>()
    for (const e of events) {
      if (e.event_type === 'agent_return' && e.agent_id) ids.add(e.agent_id)
      else if (e.actor.agent_id && !SPAWN_RETURN.has(e.event_type)) ids.add(e.actor.agent_id)
    }
    return [...ids].map((id) => AgentRunsView.run(id, events)).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1))
  }

  private static run(id: string, events: ProcessEvent[]): Run {
    const inner = events.filter((e) => e.actor.agent_id === id && !SPAWN_RETURN.has(e.event_type))
    const spawn = events.find((e) => e.event_type === 'agent_spawn' && e.agent_id === id)
    const ret = events.find((e) => e.event_type === 'agent_return' && e.agent_id === id)
    const timed = inner.filter((e) => e.duration_ms > 0)
    const span = ret?.agent_span_ms ?? (inner.length === 0 ? 0 : Math.max(...inner.map((e) => e.ts)) - Math.min(...inner.map((e) => e.ts)))
    return {
      id,
      type: ret?.actor.agent_type ?? inner[0]?.actor.agent_type ?? DASH,
      task: ret?.agent_task ?? spawn?.agent_task ?? '',
      model: inner.find((e) => e.actor.model)?.actor.model ?? ret?.actor.model ?? DASH,
      calls: ret?.agent_calls ?? inner.length,
      output: inner.reduce((sum, e) => sum + e.tokens.output, 0),
      input: inner.reduce((sum, e) => sum + e.tokens.input, 0),
      cacheRead: inner.reduce((sum, e) => sum + e.tokens.cache_read, 0),
      span,
      mean: timed.length === 0 ? 0 : timed.reduce((sum, e) => sum + e.duration_ms, 0) / timed.length,
      result: RESULT[ret?.outcome.status ?? ''] ?? 'unknown',
      start: Math.min(...[...inner, ...(ret ? [ret] : [])].map((e) => e.ts)),
      end: Math.max(...[...inner, ...(ret ? [ret] : [])].map((e) => e.ts)),
    }
  }

  /** five figures, no boxes: runs, output, share of all output, summed agent time, the top output type */
  private static strip(runs: Run[], events: ProcessEvent[]): HTMLElement {
    const output = runs.reduce((sum, r) => sum + r.output, 0)
    const all = events.reduce((sum, e) => sum + e.tokens.output, 0)
    const share = all === 0 ? 0 : Math.round((output / all) * 100)
    const byType = new Map<string, number>()
    for (const r of runs) byType.set(r.type, (byType.get(r.type) ?? 0) + r.output)
    const top = [...byType].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [DASH, 0]
    const stat = (value: string, caption: string): HTMLElement => Dom.el('div', { class: 'stat' }, Dom.el('span', { class: 'num' }, value), Dom.el('span', { class: 'caption' }, caption))
    return Dom.el('div', { class: 'stats' },
      stat(String(runs.length), 'agent runs'),
      stat(Format.count(output), 'output tokens by agents'),
      stat(`${share}%`, 'share of all output'),
      stat(Format.duration(runs.reduce((sum, r) => sum + r.span, 0)), 'agent time, summed'),
      stat(Format.count(top[1]), `most output, from ${top[0]}`))
  }

  /** an end of the time axis: the clock time, with its date when the axis runs over more than one day */
  private static tick(at: number, from: number, to: number): string {
    const iso = new Date(at).toISOString()
    if (new Date(from).toISOString().slice(0, 10) === new Date(to).toISOString().slice(0, 10)) return iso.slice(11, 19)
    return `${new Date(at).getUTCDate()} ${MONTHS[new Date(at).getUTCMonth()]} ${iso.slice(11, 16)}`
  }

  private static table(runs: Run[]): HTMLElement {
    const axis = new TimeAxis(runs.map((r): [number, number] => [r.start, r.end]))
    const from = Math.min(...runs.map((r) => r.start))
    const to = Math.max(...runs.map((r) => r.end))
    const head = Dom.el('div', { class: 'agent-head' }, ...HEAD.map((h) => Dom.el('span', { class: 'muted' }, h)))
    const track = Dom.el('span', { class: 'axis-track' },
      Dom.el('span', { class: 'axis-label num', style: 'left: 0' }, AgentRunsView.tick(from, from, to)),
      Dom.el('span', { class: 'axis-label num', style: 'right: 0' }, AgentRunsView.tick(to, from, to)),
      ...axis.breaks().map((at) => Dom.el('span', { class: 'axis-break', style: `left: ${at * 100}%` }, '··')))
    const axisRow = Dom.el('div', { class: 'agent-axis' }, ...Array.from({ length: LABEL_COLUMNS }, () => Dom.el('span', {})), track)
    const body = Dom.el('div', { class: 'agent-body' })
    const limit = Math.min(runs.length, CAP)
    let shown = PAGE
    const draw = (): void => {
      Dom.clear(body)
      for (const r of runs.slice(0, Math.min(shown, CAP))) {
        const left = axis.fraction(r.start) * 100
        const width = (axis.fraction(r.end) - axis.fraction(r.start)) * 100
        body.appendChild(Dom.el('a', { class: 'agent-row', href: Router.link('agents', r.id) },
          Dom.el('span', { class: 'agent-task', title: r.task }, r.task || r.id),
          Dom.el('span', { class: 'type' }, r.type),
          Dom.el('span', { class: 'muted model' }, r.model),
          Dom.el('span', { class: 'num' }, Format.duration(r.span)),
          Dom.el('span', { class: 'num' }, Format.thousands(r.calls)),
          Dom.el('span', { class: 'num' }, Format.thousands(r.output)),
          Dom.el('span', { class: 'num' }, Format.thousands(r.input)),
          Dom.el('span', { class: 'num' }, Format.thousands(r.cacheRead)),
          Dom.el('span', { class: 'time-cell' },
            Dom.el('span', { class: 'time-track' }, Dom.el('span', { class: 'time-bar', style: `left: ${left}%; width: ${width}%; background: ${BAR[r.type] ?? BAR_OTHER}` })))))
      }
      if (shown < limit) {
        const more = Dom.el('span', { class: 'link' }, 'Show more')
        more.addEventListener('click', () => {
          shown += PAGE
          draw()
        })
        body.appendChild(more)
      }
    }
    draw()
    const note = runs.length > CAP ? [Dom.el('p', { class: 'notice' }, `Showing the first ${CAP} of ${runs.length} runs.`)] : []
    return Dom.el('div', { class: 'agent-table' }, head, axisRow, body, ...note)
  }
}
