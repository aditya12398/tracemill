import { ActivityMapper } from '../../../hooks/process/activity-map'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { WORK_WORDS } from './words/work-words'

const WINDOW_MAX = 25

const TYPE_LABEL: Record<ProcessEvent['event_type'], string> = {
  tool_call: 'Tool call',
  stage_move: 'Stage',
  decision: 'Decision',
  user_prompt: 'Prompt',
  context_loss: 'Context loss',
  friction: 'Problem',
  commit: 'Commit',
  agent_spawn: 'Agent spawn',
  agent_return: 'Agent return',
  session_start: 'Session start',
  session_end: 'Session end',
  model_turn: 'Model turn',
}

type EventWithSource = ProcessEvent & { src_file?: string; src_offset?: number | string }

/** Work > Tasks event detail split view (board 11). */
export class WorkEventDetailPage {
  static render(host: HTMLElement, ctx: PageContext, eventId: string): void {
    const selected = ctx.events.find((e) => e.id === eventId)
    if (!selected) {
      host.appendChild(Dom.el('section', { class: 'tm-event-missing' },
        Dom.el('p', { class: 'tm-empty-note' }, WORK_WORDS.event.notFound),
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'tasks') }, WORK_WORDS.event.backToTasks)))
      return
    }

    const mapper = ActivityMapper.shared(ctx.data.config.mapping)
    const traces = TraceBuilder.build(ctx.events, 'task')
    const traceEvents = traces.find((t) => t.events.some((e) => e.id === selected.id))?.events ?? [selected]
    const taskPrompt = traceEvents.find((e) => e.event_type === 'user_prompt' && e.intent !== '')?.intent
    const taskTitle = taskPrompt || selected.task_id || WORK_WORDS.tasks.noPrompt

    const at = Math.max(0, traceEvents.findIndex((e) => e.id === selected.id))
    const start = Math.min(Math.max(0, at - Math.floor(WINDOW_MAX / 2)), Math.max(0, traceEvents.length - WINDOW_MAX))
    const windowed = traceEvents.slice(start, start + WINDOW_MAX)

    const leftCol = WorkEventDetailPage.renderTraceColumn(windowed, selected, taskTitle, traceEvents.length, mapper)
    const rightCol = WorkEventDetailPage.renderDrawer(selected, traceEvents, at, ctx, mapper)
    host.appendChild(Dom.el('section', { class: 'tm-event-split' }, leftCol, rightCol))
  }

  private static renderTraceColumn(
    windowed: ProcessEvent[],
    selected: ProcessEvent,
    taskTitle: string,
    total: number,
    mapper: ActivityMapper,
  ): HTMLElement {
    const header = Dom.el('div', { class: 'tm-event-trace-head' },
      WORK_WORDS.event.taskHeader(taskTitle, windowed.length, total))

    const rows = windowed.map((e) => {
      const mapped = mapper.map(e)
      const time = new Date(e.ts).toISOString().slice(11, 19)
      const isSelected = e.id === selected.id
      if (e.event_type === 'context_loss') {
        const kind = e.context_loss_kind ? Format.step(e.context_loss_kind) : 'Compaction'
        return Dom.el('a', {
          class: isSelected ? 'tm-trace-row tm-trace-break selected' : 'tm-trace-row tm-trace-break',
          href: ReportRouter.link('work', 'event', e.id),
          'aria-current': isSelected ? 'true' : 'false',
        },
        Dom.el('span', { class: 'tm-trace-time tm-mono tm-muted' }, time),
        Dom.el('span', { class: 'tm-dot' }),
        Dom.el('span', { class: 'tm-trace-type' }, `${TYPE_LABEL[e.event_type]}  ·  ${kind}`),
        Dom.el('span', { class: 'tm-trace-detail tm-muted' }, WORK_WORDS.event.contextLossBreak))
      }

      const cmd = [e.command_head, e.command_sub].filter(Boolean).join(' ')
      const problem = e.event_type === 'friction' && e.friction_kind ? Format.step(e.friction_kind) : null
      const detail = e.intent || e.file_paths[0] || cmd || (problem === null ? mapped.step : 'the call before it')
      const statusText = WorkEventDetailPage.shortStatus(e)
      const dotCls = WorkEventDetailPage.dotClass(e)
      const statusCls = e.outcome.status === 'fail' ? 'tm-trace-status tm-bad' : e.outcome.status === 'ok' ? 'tm-trace-status tm-good' : 'tm-trace-status tm-muted'
      return Dom.el('a', {
        class: isSelected ? 'tm-trace-row selected' : 'tm-trace-row',
        href: ReportRouter.link('work', 'event', e.id),
        'aria-current': isSelected ? 'true' : 'false',
      },
      Dom.el('span', { class: 'tm-trace-time tm-mono tm-muted' }, time),
      Dom.el('span', { class: dotCls }),
      Dom.el('span', { class: 'tm-trace-type' }, `${TYPE_LABEL[e.event_type]}  ·  ${problem ?? mapped.group}`),
      Dom.el('span', { class: 'tm-trace-detail' }, detail),
      Dom.el('span', { class: statusCls }, statusText))
    })

    const caption = Dom.el('p', { class: 'tm-trace-caption tm-muted' }, WORK_WORDS.event.contextLossCaption)
    return Dom.el('div', { class: 'tm-event-trace' }, header, Dom.el('div', { class: 'tm-trace-list' }, ...rows), caption)
  }

  private static renderDrawer(
    e: ProcessEvent,
    traceEvents: ProcessEvent[],
    at: number,
    ctx: PageContext,
    mapper: ActivityMapper,
  ): HTMLElement {
    const time = new Date(e.ts).toISOString().slice(11, 19)
    const prevAttrs: Record<string, string> = { type: 'button', class: 'tm-btn-subtle', 'data-control': 'prev-event' }
    if (at <= 0) prevAttrs.disabled = ''
    const prevBtn = Dom.el('button', prevAttrs, WORK_WORDS.event.prevButton)
    if (at > 0) {
      const prevId = traceEvents[at - 1].id
      prevBtn.addEventListener('click', () => ctx.navigate(ReportRouter.link('work', 'event', prevId)))
    }

    const nextAttrs: Record<string, string> = { type: 'button', class: 'tm-btn-subtle', 'data-control': 'next-event' }
    if (at >= traceEvents.length - 1) nextAttrs.disabled = ''
    const nextBtn = Dom.el('button', nextAttrs, WORK_WORDS.event.nextButton)
    if (at < traceEvents.length - 1) {
      const nextId = traceEvents[at + 1].id
      nextBtn.addEventListener('click', () => ctx.navigate(ReportRouter.link('work', 'event', nextId)))
    }

    const topHead = Dom.el('div', { class: 'tm-event-drawer-head' },
      Dom.el('div', { class: 'tm-event-title-wrap' },
        Dom.el('h2', { class: 'tm-event-title' }, WORK_WORDS.event.heading(time)),
        Dom.el('span', { class: 'tm-event-kind' },
          Dom.el('span', { class: WorkEventDetailPage.dotClass(e) }),
          TYPE_LABEL[e.event_type])),
      Dom.el('div', { class: 'tm-event-nav' }, prevBtn, nextBtn))

    const mapped = mapper.map(e)
    const sessionName = ctx.data.sessionNames?.[e.session_id]
    const sessionVal = sessionName ? `${sessionName} (${e.session_id.slice(0, 8)})` : e.session_id
    const srcEv = e as EventWithSource
    const hasEvidence = typeof srcEv.src_file === 'string' && srcEv.src_file !== '' && srcEv.src_offset !== undefined && srcEv.src_offset !== ''
    const evidenceVal = hasEvidence ? `${srcEv.src_file}@${srcEv.src_offset}` : WORK_WORDS.event.evidenceMissing
    const timestamp = `${new Date(e.ts).toISOString().slice(0, 19).replace('T', ' ')} +00:00`
    const cmd = [e.command_head, e.command_sub].filter(Boolean).join(' ')
    const actorVal = e.actor.kind === 'agent'
      ? `agent${e.actor.agent_id ? ` ${e.actor.agent_id.slice(0, 8)}` : ''}${e.actor.agent_type ? ` (${e.actor.agent_type})` : ''}`
      : 'main'
    const decisionVal = e.decision ? `${e.decision.question}  →  ${e.decision.choice}` : WORK_WORDS.event.none
    const outcomeVal = WorkEventDetailPage.fullOutcome(e)
    const tokensVal = `${Format.count(e.tokens.output)} out  ·  ${Format.count(e.tokens.input)} new input  ·  ${Format.count(e.tokens.cache_read)} cache read`

    const L = WORK_WORDS.event.labels
    const S = WORK_WORDS.event.sections

    return Dom.el('aside', { class: 'tm-event-drawer' },
      topHead,
      WorkEventDetailPage.section(S.whenWhere, [
        [L.timestamp, timestamp, true],
        [L.run, e.run_id || WORK_WORDS.event.none, false],
        [L.session, sessionVal, true],
        [L.task, e.task_id || WORK_WORDS.event.none, false],
        [L.caseName, e.case || WORK_WORDS.event.none, false],
        [L.stage, e.stage || WORK_WORDS.event.none, false],
        [L.source, `${e.source}  ·  approximate: ${e.approximate ? 'yes' : 'no'}`, false],
        [L.evidence, evidenceVal, true],
      ]),
      WorkEventDetailPage.section(S.who, [
        [L.actor, actorVal, false],
        [L.model, e.actor.model || WORK_WORDS.event.none, false],
      ]),
      WorkEventDetailPage.section(S.what, [
        [L.rawTool, e.raw_tool || WORK_WORDS.event.none, false],
        [L.command, cmd || WORK_WORDS.event.none, true],
        [L.files, e.file_paths.length ? e.file_paths.join(', ') : WORK_WORDS.event.none, true],
        [L.activity, `${mapped.group} › ${mapped.step}`, false],
      ]),
      WorkEventDetailPage.section(S.why, [
        [L.intent, e.intent || WORK_WORDS.event.none, false],
        [L.decision, decisionVal, false],
      ]),
      WorkEventDetailPage.section(S.result, [
        [L.outcome, outcomeVal, false],
        [L.duration, e.duration_ms > 0 ? Format.duration(e.duration_ms) : WORK_WORDS.event.none, false],
        [L.commit, e.commit_sha || (WorkEventDetailPage.isCommit(e) ? WORK_WORDS.event.commitNoSha : WORK_WORDS.event.none), true],
      ]),
      WorkEventDetailPage.section(S.cost, [
        [L.tokens, tokensVal, true],
      ]))
  }

  private static section(title: string, rows: ReadonlyArray<[string, string, boolean]>): HTMLElement {
    return Dom.el('section', { class: 'tm-event-section' },
      Dom.el('h3', { class: 'tm-event-section-title' }, title),
      ...rows.map(([label, value, mono]) =>
        Dom.el('div', { class: 'tm-event-kv' },
          Dom.el('span', { class: 'tm-event-k tm-muted' }, label),
          Dom.el('span', { class: mono ? 'tm-event-v tm-mono' : 'tm-event-v' }, value))))
  }

  private static shortStatus(e: ProcessEvent): string {
    if (e.friction_kind === 'retry') return 'retry'
    if (e.outcome.status === 'fail' && e.outcome.tests_failed !== undefined) return `fail ${e.outcome.tests_failed}`
    if (e.outcome.status === 'ok' && e.outcome.tests_passed !== undefined) return `pass ${e.outcome.tests_passed}`
    return e.outcome.status === 'unknown' ? '' : e.outcome.status
  }

  private static fullOutcome(e: ProcessEvent): string {
    const parts: string[] = [e.outcome.status]
    if (e.outcome.tests_passed !== undefined || e.outcome.tests_failed !== undefined) {
      const stats: string[] = []
      if (e.outcome.tests_passed !== undefined) stats.push(`${e.outcome.tests_passed} passed`)
      if (e.outcome.tests_failed !== undefined) stats.push(`${e.outcome.tests_failed} failed`)
      parts.push(stats.join(', '))
    }
    return parts.join('  ·  ')
  }

  private static dotClass(e: ProcessEvent): string {
    if (e.event_type === 'user_prompt' && e.prompt_tag === 'correction') return 'tm-dot bad'
    if (e.event_type === 'decision' || e.event_type === 'user_prompt') return 'tm-dot accent'
    if (e.event_type === 'friction') return 'tm-dot warn'
    if (e.event_type === 'commit') return 'tm-dot good'
    return 'tm-dot'
  }

  /** a commit step can arrive without a sha (for example `git commit -q`); it is still a commit */
  private static isCommit(e: ProcessEvent): boolean {
    return e.event_type === 'commit' || (e.command_head === 'git' && e.command_sub === 'commit')
  }
}
