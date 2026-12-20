import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { TimeAxis } from '../../viewer/client/time-axis'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { WORK_WORDS } from './words/work-words'

const SPAWN_RETURN = new Set<ProcessEvent['event_type']>(['agent_spawn', 'agent_return'])
const DASH = '–'
const BAR_COLORS: Record<string, string> = {
  implementer: '#2f4b6e',
  verifier: '#6f8240',
  'kb-lookup': '#b3841f',
}
const BAR_OTHER = '#9a8f80'

interface HelperRun {
  id: string
  type: string
  task: string
  model: string
  span: number
  calls: number
  output: number
  input: number
  cacheRead: number
  start: number
  end: number
  parent: string
  spawnIndex: number
  stage: string
  modelCalls: number
  toolCalls: number
  failedCount: number
  eventCount: number
}

/** Work > Helpers page and agent detail route (board 10). */
export class WorkHelpersPage {
  static render(host: HTMLElement, ctx: PageContext, agentId?: string): void {
    const runs = WorkHelpersPage.collectRuns(ctx.events)
    if (runs.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, WORK_WORDS.helpers.empty))
      return
    }

    if (agentId !== undefined && !runs.some((r) => r.id === agentId)) {
      host.appendChild(Dom.el('section', { class: 'tm-agent-missing' },
        Dom.el('p', { class: 'tm-empty-note' }, WORK_WORDS.helpers.notFound),
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'helpers') }, WORK_WORDS.helpers.backToHelpers)))
      return
    }

    let selectedId = agentId ?? runs[0].id
    const kpiRow = WorkHelpersPage.renderKpis(runs, ctx.events)
    const axis = new TimeAxis(runs.map((r): [number, number] => [r.start, r.end]))
    const from = Math.min(...runs.map((r) => r.start))
    const to = Math.max(...runs.map((r) => r.end))
    const rangeLabel = `${new Date(from).toISOString().slice(11, 16)}  →  ${new Date(to).toISOString().slice(11, 16)}`

    const thead = Dom.el('thead', {},
      Dom.el('tr', {},
        ...WORK_WORDS.helpers.columns.map((col) => Dom.el('th', {}, col)),
        Dom.el('th', { class: 'tm-agent-axis-head tm-mono' }, rangeLabel)))
    const tbody = Dom.el('tbody', {})
    const detailHost = Dom.el('div', { class: 'tm-agent-detail-host' })

    const draw = (): void => {
      Dom.clear(tbody)
      for (const r of runs) {
        const isSelected = r.id === selectedId
        const left = axis.fraction(r.start) * 100
        const rawWidth = (axis.fraction(r.end) - axis.fraction(r.start)) * 100
        const width = Math.max(2, rawWidth)
        const barColor = BAR_COLORS[r.type] ?? BAR_OTHER
        const row = Dom.el('tr', { class: isSelected ? 'tm-agent-row selected' : 'tm-agent-row', 'data-agent': r.id },
          Dom.el('td', { class: 'tm-agent-task-cell' },
            Dom.el('a', {
              class: 'tm-btn-link',
              href: ReportRouter.link('work', 'agent', r.id),
            }, r.task || r.id)),
          Dom.el('td', {}, r.type),
          Dom.el('td', { class: 'tm-mono tm-muted' }, r.model),
          Dom.el('td', { class: 'tm-mono' }, Format.duration(r.span)),
          Dom.el('td', { class: 'tm-mono' }, Format.thousands(r.calls)),
          Dom.el('td', { class: 'tm-mono' }, Format.count(r.output)),
          Dom.el('td', { class: 'tm-mono' }, Format.count(r.input)),
          Dom.el('td', { class: 'tm-mono' }, Format.count(r.cacheRead)),
          Dom.el('td', { class: 'tm-agent-timeline-cell' },
            Dom.el('span', { class: 'tm-bar-track tm-agent-track' },
              Dom.el('span', {
                class: 'tm-agent-bar',
                style: `left: ${left}%; width: ${width}%; background: ${barColor}`,
              }))))
        row.addEventListener('click', () => {
          selectedId = r.id
          draw()
        })
        tbody.appendChild(row)
      }

      Dom.clear(detailHost)
      const chosen = runs.find((r) => r.id === selectedId) ?? runs[0]
      detailHost.appendChild(WorkHelpersPage.renderDetail(chosen))
    }

    draw()
    const table = Dom.el('table', { class: 'tm-table tm-agent-table' }, thead, tbody)
    host.appendChild(Dom.el('section', { class: 'tm-work-helpers' }, kpiRow, table, detailHost))
  }

  private static renderKpis(runs: HelperRun[], allEvents: ProcessEvent[]): HTMLElement {
    const agentOutput = runs.reduce((sum, r) => sum + r.output, 0)
    const totalOutput = allEvents.reduce((sum, e) => sum + e.tokens.output, 0)
    const sharePct = totalOutput === 0 ? 0 : Math.round((agentOutput / totalOutput) * 100)
    const summedMs = runs.reduce((sum, r) => sum + r.span, 0)

    const byType = new Map<string, number>()
    for (const r of runs) byType.set(r.type, (byType.get(r.type) ?? 0) + r.output)
    const top = [...byType].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? [DASH, 0]

    const kpi = (value: string, label: string): HTMLElement =>
      Dom.el('div', { class: 'tm-kpi' },
        Dom.el('span', { class: 'tm-kpi-val' }, value),
        Dom.el('span', { class: 'tm-kpi-lbl' }, label))

    const K = WORK_WORDS.helpers.kpis
    return Dom.el('div', { class: 'tm-kpi-row' },
      kpi(String(runs.length), K.runs),
      kpi(Format.count(agentOutput), K.output),
      kpi(`${sharePct}%`, K.share),
      kpi(Format.duration(summedMs), K.summedTime),
      kpi(Format.count(top[1]), K.mostOutput(top[0])))
  }

  private static renderDetail(run: HelperRun): HTMLElement {
    const summaryParts = [
      `${run.modelCalls} model ${run.modelCalls === 1 ? 'call' : 'calls'}`,
      `${run.toolCalls} tool ${run.toolCalls === 1 ? 'action' : 'actions'}`,
      `${run.failedCount} failed`,
    ]
    return Dom.el('div', { class: 'tm-agent-detail' },
      Dom.el('div', { class: 'tm-agent-detail-head' },
        Dom.el('h2', { class: 'tm-page-h' }, run.task || run.id),
        Dom.el('a', {
          class: 'tm-btn-link',
          href: ReportRouter.link('work', 'tasks', undefined, { agent: run.id }),
        }, WORK_WORDS.helpers.openEvents(run.eventCount))),
      Dom.el('p', { class: 'tm-muted' },
        WORK_WORDS.helpers.spawnedLine(run.parent, run.spawnIndex, run.stage, Format.duration(run.span), run.id.slice(0, 8))),
      Dom.el('p', { class: 'tm-agent-detail-stats' }, summaryParts.join('  ·  ')))
  }

  private static collectRuns(events: ProcessEvent[]): HelperRun[] {
    const ids = new Set<string>()
    for (const e of events) {
      if (e.event_type === 'agent_return' && e.agent_id) ids.add(e.agent_id)
      else if (e.actor.agent_id && !SPAWN_RETURN.has(e.event_type)) ids.add(e.actor.agent_id)
    }
    return [...ids].map((id) => {
      const inner = events.filter((e) => e.actor.agent_id === id && !SPAWN_RETURN.has(e.event_type))
      const spawnIdx = events.findIndex((e) => e.event_type === 'agent_spawn' && e.agent_id === id)
      const spawn = spawnIdx >= 0 ? events[spawnIdx] : undefined
      const ret = events.find((e) => e.event_type === 'agent_return' && e.agent_id === id)
      const timedPoints = [...inner, ...(ret ? [ret] : []), ...(spawn ? [spawn] : [])]
      const start = Math.min(...timedPoints.map((e) => e.ts))
      const end = Math.max(...timedPoints.map((e) => e.ts))
      const span = ret?.agent_span_ms ?? Math.max(0, end - start)
      return {
        id,
        type: ret?.actor.agent_type ?? spawn?.actor.agent_type ?? inner[0]?.actor.agent_type ?? DASH,
        task: spawn?.agent_task ?? ret?.agent_task ?? spawn?.intent ?? ret?.intent ?? '',
        model: inner.find((e) => e.actor.model)?.actor.model ?? ret?.actor.model ?? DASH,
        span,
        calls: ret?.agent_calls ?? inner.length,
        output: inner.reduce((sum, e) => sum + e.tokens.output, 0),
        input: inner.reduce((sum, e) => sum + e.tokens.input, 0),
        cacheRead: inner.reduce((sum, e) => sum + e.tokens.cache_read, 0),
        start,
        end,
        parent: spawn?.actor.kind ?? 'main',
        spawnIndex: spawnIdx >= 0 ? spawnIdx : 0,
        stage: spawn?.stage || ret?.stage || DASH,
        modelCalls: inner.filter((e) => e.event_type === 'model_turn').length,
        toolCalls: inner.filter((e) => e.event_type === 'tool_call').length,
        failedCount: inner.filter((e) => e.outcome.status === 'fail').length,
        eventCount: timedPoints.length,
      }
    }).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1))
  }
}
