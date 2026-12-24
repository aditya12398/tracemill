import { ActivityLabel } from './activity-label'
import type { ActivityMapper } from '../../../hooks/process/activity-map'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { ReportRouter } from './report-router'
import { CappedRows } from './ui/templates/capped-rows'
import { NumberRow } from './ui/templates/number-row'
import type { TaskGroup } from './work-tasks-index'
import { WORK_WORDS } from './words/work-words'

const W = WORK_WORDS.tasks
/** a task this short shows every event under a filter too */
const ALWAYS_WHOLE = 6

export interface TaskDetailSpec {
  task: TaskGroup
  session: string
  mapper: ActivityMapper
  /** the events the filter marks; null when there is no event filter */
  matcher: ((e: ProcessEvent) => boolean) | null
  /** keys of the tasks asked to show every event */
  whole: Set<string>
  /** rows asked for, as the list keeps them */
  limits: Map<string, number>
}

/** The picked task: what it was, three numbers and its events. */
export class WorkTasksDetail {
  static render(spec: TaskDetailSpec): HTMLElement {
    const { task } = spec
    const events = Dom.el('div', { class: 'tm-tasks-events tm-scroll-own' })
    WorkTasksDetail.fill(events, spec)
    const at = `${Format.dayTime(task.started).replace(/ \d{2}:\d{2}$/, '')} · ${new Date(task.started).toISOString().slice(11, 19)}`
    return Dom.el('article', { class: 'tm-tasks-detail', 'data-task': task.key },
      Dom.el('h3', { class: 'tm-tasks-title tm-wrap' }, task.title),
      Dom.el('p', { class: 'tm-tasks-sub tm-wrap' }, `${spec.session} · ${at}`),
      ...(task.hasCorrection
        ? [Dom.el('p', { class: 'tm-task-tag tm-bad' }, Dom.el('span', { class: 'tm-dot bad', 'aria-hidden': 'true' }), W.correctionTag)]
        : []),
      NumberRow.render([
        { value: Format.duration(task.durationMs ?? 0), missing: task.durationMs === null, label: W.timeLabel, hint: W.timeHint },
        { value: Format.thousands(task.events.length), label: W.eventsLabel(task.events.length), hint: W.eventsHint },
        { value: Format.thousands(task.failedCount), label: W.failedSuffix, hint: W.failedHint, tone: task.failedCount > 0 ? 'bad' : undefined },
      ]),
      events)
  }

  private static fill(box: HTMLElement, spec: TaskDetailSpec): void {
    const { task, matcher } = spec
    Dom.clear(box)
    const whole = matcher === null || spec.whole.has(task.key) || task.events.length <= ALWAYS_WHOLE
    const relevant = whole ? [] : task.events.filter(matcher!)
    const shown = whole ? task.events : (relevant.length > 0 ? relevant : task.events.slice(0, ALWAYS_WHOLE))
    CappedRows.fill({
      into: box,
      count: shown.length,
      selected: -1,
      row: (i) => WorkTasksDetail.eventRow(shown[i], spec.mapper, matcher?.(shown[i]) ?? false),
      limits: spec.limits,
      key: `events:${task.key}`,
    })
    if (shown.length < task.events.length) {
      const all = Dom.el('button', { type: 'button', class: 'tm-btn-link tm-task-more' }, W.showAll(task.events.length))
      all.addEventListener('click', () => {
        spec.whole.add(task.key)
        WorkTasksDetail.fill(box, spec)
      })
      box.appendChild(all)
    }
  }

  private static eventRow(e: ProcessEvent, mapper: ActivityMapper, highlighted = false): HTMLElement {
    const mapped = mapper.map(e)
    const time = new Date(e.ts).toISOString().slice(11, 19)
    const cmd = [e.command_head, e.command_sub].filter(Boolean).join(' ')
    // a question lasts until your answer: say how long you took when it was a minute or more
    const waited = e.event_type === 'decision' && e.duration_ms >= 60_000 ? WORK_WORDS.tasks.answeredAfter(Format.duration(e.duration_ms)) : ''
    const detail = `${e.file_paths[0] ?? (cmd || e.intent || mapped.step)}${waited}`
    const status = e.friction_kind === 'retry'
      ? 'retry'
      : e.outcome.status === 'fail'
        ? WORK_WORDS.tasks.failedStatus
        : e.outcome.status === 'ok'
          ? 'ok'
          : ''
    const statusCls = status === WORK_WORDS.tasks.failedStatus ? 'tm-ev-status tm-bad' : status === 'ok' ? 'tm-ev-status tm-good' : 'tm-ev-status tm-warn'
    return Dom.el('a', {
      class: highlighted ? 'tm-task-event highlighted' : 'tm-task-event',
      href: ReportRouter.link('work', 'event', e.id),
    },
    Dom.el('span', { class: 'tm-ev-time tm-mono tm-muted' }, time),
    // a model turn's text is the agent's reply; other groups in the words Cost uses
    Dom.el('span', { class: 'tm-ev-activity' }, e.event_type === 'model_turn' ? WORK_WORDS.tasks.agentReply : e.event_type === 'stage_move' ? WORK_WORDS.tasks.newStage : ActivityLabel.plain(mapped.group)),
    Dom.el('span', { class: 'tm-ev-detail' }, detail),
    Dom.el('span', { class: statusCls }, status))
  }
}
