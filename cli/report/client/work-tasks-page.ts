import { ActivityLabel } from './activity-label'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { LoopFlag } from '../../../hooks/process/analysis/loop-flag'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { Variants } from '../../../hooks/process/analysis/variants'
import type { ProcessEvent } from '../../../hooks/process/event'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { SessionLabels } from './session-labels'
import { WORK_WORDS } from './words/work-words'

type PillId = 'all' | 'prompts' | 'correction' | 'failed' | 'commit' | 'decision' | 'agent' | 'context_loss'
type FilterId = PillId | 'loop' | 'after-commit' | 'friction'

interface TaskGroup {
  key: string
  taskId: string
  sessionId: string
  title: string
  events: ProcessEvent[]
  hasCorrection: boolean
  failedCount: number
  durationMs: number
}

const PILL_DEFS: ReadonlyArray<{ id: PillId; label: string; match: (e: ProcessEvent) => boolean }> = [
  { id: 'all', label: WORK_WORDS.tasks.pills.all, match: () => true },
  { id: 'prompts', label: WORK_WORDS.tasks.pills.prompts, match: (e) => e.event_type === 'user_prompt' },
  { id: 'correction', label: WORK_WORDS.tasks.pills.correction, match: (e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction' },
  { id: 'failed', label: WORK_WORDS.tasks.pills.failed, match: (e) => e.outcome.status === 'fail' && !FailureEcho.is(e) },
  { id: 'commit', label: WORK_WORDS.tasks.pills.commit, match: (e) => e.event_type === 'commit' },
  { id: 'decision', label: WORK_WORDS.tasks.pills.decision, match: (e) => e.event_type === 'decision' },
  { id: 'agent', label: WORK_WORDS.tasks.pills.agent, match: (e) => e.event_type === 'agent_spawn' },
  { id: 'context_loss', label: WORK_WORDS.tasks.pills.context_loss, match: (e) => e.event_type === 'context_loss' },
]

/** Work > Tasks page (board 08). */
export class WorkTasksPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const query = ctx.route.query ?? {}
    if (query.event) {
      ctx.navigate(ReportRouter.link('work', 'event', query.event))
      return
    }

    const mapper = ActivityMapper.shared(ctx.data.config.mapping)
    const tasks = WorkTasksPage.buildTasks(ctx.events, ctx.data.events)
    const sessions = SessionLabels.of(ctx.events)
    const loopTaskKeys = WorkTasksPage.findLoopTaskKeys(ctx)

    let activeFilter: FilterId = WorkTasksPage.normalizeFilter(query.filter)
    let searchQuery = query.q ?? ''
    let stepFilter = (query.step ?? '').trim().toLowerCase()
    let agentFilter = (query.agent ?? '').trim()
    let taskFilter = (query.task ?? '').trim()
    let fileFilter = (query.file ?? '').trim()
    let modeFilter = (query.mode ?? '').trim()
    let pathFilter = (query.path ?? '').trim()
    let idsFilter = new Set((query.ids ?? '').split(',').map((s) => s.trim()).filter(Boolean))

    const pathTaskKeys = new Set<string>()
    if (pathFilter) {
      const variants = Variants.key(TraceBuilder.build(ctx.events, 'task'), mapper)
      for (const v of variants) {
        const label = v.path.length > 0 ? v.path.map((s) => Format.step(s)).join(' → ') : 'No change, test or commit'
        if (label === pathFilter) for (const id of v.traceIds) pathTaskKeys.add(id)
      }
    }

    // If ?filter=<failureModeId> was passed, treat it as a failure-mode filter automatically
    if (!modeFilter && query.filter) {
      const candidate = query.filter.trim()
      if (ctx.data.failureModes.some((m) => m.id === candidate)) modeFilter = candidate
    }
    const modeObj = modeFilter ? ctx.data.failureModes.find((m) => m.id === modeFilter) ?? null : null
    const modeEventIds = new Set((modeObj?.sampleEvents ?? []).map((ev) => ev.id))

    const openKeys = new Set<string>()
    if (taskFilter) {
      const target = tasks.find((t) => t.key === taskFilter || t.taskId === taskFilter)
      if (target) openKeys.add(target.key)
    } else if (tasks.length > 0) {
      openKeys.add(tasks[0].key)
    }

    const pillButtons = new Map<PillId, HTMLElement>()
    const pillRow = Dom.el('div', { class: 'tm-work-pills tm-pill-row', role: 'group', 'aria-label': 'Event filters' })
    for (const def of PILL_DEFS) {
      const count = ctx.events.filter(def.match).length
      const btn = Dom.el('button', {
        type: 'button',
        class: 'tm-work-pill tm-btn-subtle',
        'data-filter': def.id,
        'aria-pressed': 'false',
      }, `${def.label} ${Format.thousands(count)}`)
      btn.addEventListener('click', () => {
        activeFilter = def.id
        updatePills()
        drawList()
      })
      pillButtons.set(def.id, btn)
      pillRow.appendChild(btn)
    }

    const searchInput = Dom.el('input', {
      type: 'search',
      class: 'tm-task-search',
      'data-control': 'task-search',
      placeholder: WORK_WORDS.tasks.searchPlaceholder,
      'aria-label': WORK_WORDS.tasks.searchPlaceholder,
    }) as HTMLInputElement
    searchInput.value = searchQuery

    const topBar = Dom.el('div', { class: 'tm-tasks-toolbar' }, pillRow, searchInput)
    const contextBar = Dom.el('div', { class: 'tm-tasks-context' })
    const list = Dom.el('div', { class: 'tm-tasks-list' })
    const footer = Dom.el('p', { class: 'tm-tasks-footer tm-muted' }, WORK_WORDS.tasks.footerHint)
    const showAllEventsFor = new Set<string>()

    const updatePills = (): void => {
      for (const [id, btn] of pillButtons) {
        const on = activeFilter === id
        btn.setAttribute('class', on ? 'tm-work-pill tm-btn-subtle active' : 'tm-work-pill tm-btn-subtle')
        btn.setAttribute('aria-pressed', String(on))
      }
    }

    const eventMatchesMode = (e: ProcessEvent): boolean => {
      if (!modeFilter) return true
      if (modeEventIds.size > 0) return modeEventIds.has(e.id)
      if (modeFilter === 'permission_denial') return e.friction_kind === 'permission_denial'
      if (modeFilter === 'hook_block') return e.friction_kind === 'hook_block'
      if (modeFilter === 'tool_error') return e.friction_kind === 'tool_error' || e.outcome.status === 'fail'
      if (modeFilter === 'syntax_edit') return e.outcome.status === 'fail' || e.raw_tool === 'Edit' || e.raw_tool === 'Write'
      if (modeFilter === 'wrong_file') return e.event_type === 'context_loss' || e.outcome.status === 'fail'
      if (modeFilter === 'cost') return (e.tokens?.output ?? 0) > 0 && e.event_type === 'model_turn'
      if (modeFilter === 'rework') return e.event_type === 'stage_move' || e.friction_kind === 'retry'
      return false
    }

    const matchesTask = (task: TaskGroup): boolean => {
      if (idsFilter.size > 0) {
        return task.events.some((e) => idsFilter.has(e.id))
      }
      if (taskFilter && task.key !== taskFilter && task.taskId !== taskFilter) return false
      if (pathFilter && !pathTaskKeys.has(task.key)) return false
      if (fileFilter && !task.events.some((e) => e.file_paths.includes(fileFilter))) return false
      if (agentFilter && !task.events.some((e) => e.actor.agent_id === agentFilter || e.agent_id === agentFilter)) return false
      if (stepFilter && !task.events.some((e) => {
        const mapped = mapper.map(e)
        const g = mapped.group.toLowerCase()
        const s = mapped.step.toLowerCase()
        return g === stepFilter || s === stepFilter || `${g}s` === stepFilter || stepFilter.replace(/s\b/, '') === g
      })) return false
      if (modeFilter) {
        if (modeFilter === 'loop') {
          if (!loopTaskKeys.has(task.key) && !task.events.some((e) => modeEventIds.has(e.id))) return false
        } else if (!task.events.some(eventMatchesMode)) {
          return false
        }
      }

      if (activeFilter === 'loop') {
        if (!loopTaskKeys.has(task.key)) return false
      } else if (activeFilter === 'after-commit') {
        if (!WorkTasksPage.hasAfterCommit(task)) return false
      } else if (activeFilter === 'friction') {
        if (!task.events.some((e) => e.event_type === 'friction' || e.friction_kind !== undefined)) return false
      } else if (activeFilter !== 'all') {
        const def = PILL_DEFS.find((p) => p.id === activeFilter)
        if (def && !task.events.some(def.match)) return false
      }

      const needle = searchQuery.trim().toLowerCase()
      if (needle !== '') {
        const hit = task.title.toLowerCase().includes(needle) || task.events.some((e) =>
          [e.intent, e.raw_tool, e.command_head, e.command_sub, e.commit_sha, ...e.file_paths]
            .some((s) => s.toLowerCase().includes(needle)))
        if (!hit) return false
      }
      return true
    }

    const clearFilters = (): void => {
      activeFilter = 'all'
      searchQuery = ''
      searchInput.value = ''
      stepFilter = ''
      agentFilter = ''
      taskFilter = ''
      fileFilter = ''
      modeFilter = ''
      pathFilter = ''
      idsFilter = new Set()
      updatePills()
      drawList()
    }

    const drawContext = (matchedCount: number): void => {
      Dom.clear(contextBar)
      const parts: string[] = []
      if (idsFilter.size > 0) {
        parts.push(`${idsFilter.size} referenced ${idsFilter.size === 1 ? 'event' : 'events'}`)
      } else {
        if (modeFilter) parts.push(modeObj ? `${modeObj.name} (${modeObj.count} times)` : `Cause: ${modeFilter}`)
        if (pathFilter) parts.push(`Path: ${pathFilter}`)
        if (fileFilter) parts.push(`File: ${fileFilter}`)
        if (activeFilter === 'loop') parts.push('Tasks with loops (repeated edit → test cycles)')
        else if (activeFilter === 'after-commit') parts.push('Tasks with edits or failures after a commit')
        else if (activeFilter === 'friction') parts.push('Tasks with a blocked or failed call')
        else if (activeFilter === 'failed') parts.push('Tasks with failed tool calls or tests')
        else if (activeFilter === 'correction') parts.push('Tasks where you corrected Claude')
        if (stepFilter) parts.push(`Step: ${stepFilter}`)
        if (agentFilter) parts.push(`Helper: ${agentFilter}`)
        if (taskFilter) parts.push(`Task: ${taskFilter}`)
      }
      if (parts.length === 0) {
        contextBar.setAttribute('hidden', '')
        return
      }
      contextBar.removeAttribute('hidden')
      const clearBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link', 'data-control': 'clear-context' }, 'Clear filter')
      clearBtn.addEventListener('click', clearFilters)
      contextBar.appendChild(Dom.el('span', { class: 'tm-dot accent', 'aria-hidden': 'true' }))
      contextBar.appendChild(Dom.el('span', {}, `Showing ${matchedCount} ${matchedCount === 1 ? 'task' : 'tasks'} — ${parts.join(' · ')}. Relevant steps are highlighted below.`))
      contextBar.appendChild(clearBtn)
    }

    const drawList = (): void => {
      Dom.clear(list)
      const matched = tasks.filter(matchesTask)
      const hasFocusedFilter = activeFilter !== 'all' || Boolean(stepFilter || agentFilter || taskFilter || fileFilter || modeFilter || pathFilter || idsFilter.size > 0)
      drawContext(matched.length)
      if (matched.length === 0) {
        const clearBtn = Dom.el('button', {
          type: 'button',
          class: 'tm-btn-subtle',
          'data-control': 'clear-filter',
        }, WORK_WORDS.tasks.clearFilter)
        clearBtn.addEventListener('click', clearFilters)
        list.appendChild(Dom.el('div', { class: 'tm-empty-note' },
          Dom.el('span', {}, `${WORK_WORDS.tasks.emptyFilter} `),
          clearBtn))
        return
      }
      if (hasFocusedFilter) {
        for (const task of matched.slice(0, 8)) openKeys.add(task.key)
      }
      const focusMatcher = hasFocusedFilter
        ? (e: ProcessEvent): boolean => {
            if (idsFilter.size > 0) return idsFilter.has(e.id)
            if (fileFilter) return e.file_paths.includes(fileFilter)
            if (modeFilter) return modeFilter === 'loop' ? (e.outcome.status === 'fail' || e.friction_kind !== undefined || modeEventIds.has(e.id)) : eventMatchesMode(e)
            if (stepFilter) {
              const mapped = mapper.map(e)
              if (mapped.group.toLowerCase() === stepFilter || mapped.step.toLowerCase() === stepFilter) {
                return activeFilter === 'failed' ? e.outcome.status === 'fail' : true
              }
              return false
            }
            if (activeFilter === 'failed') return e.outcome.status === 'fail'
            if (activeFilter === 'friction') return e.event_type === 'friction' || e.friction_kind !== undefined
            if (activeFilter === 'correction') return e.event_type === 'user_prompt' && e.prompt_tag === 'correction'
            if (activeFilter === 'loop' || activeFilter === 'after-commit') {
              return e.outcome.status === 'fail' || e.friction_kind !== undefined || e.event_type === 'commit'
            }
            return true
          }
        : null
      for (const task of matched) {
        list.appendChild(WorkTasksPage.renderTaskRow(task, mapper, openKeys, showAllEventsFor, focusMatcher, sessions))
      }
    }

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value
      drawList()
    })

    updatePills()
    drawList()
    host.appendChild(Dom.el('section', { class: 'tm-work-tasks' }, topBar, contextBar, list, footer))
  }

  private static renderTaskRow(
    task: TaskGroup,
    mapper: ActivityMapper,
    openKeys: Set<string>,
    showAllEventsFor: Set<string>,
    focusMatcher: ((e: ProcessEvent) => boolean) | null,
    sessions: ReadonlyMap<string, string>,
  ): HTMLElement {
    const glyph = Dom.el('span', { class: 'tm-task-glyph' })
    const headChildren: (Node | string)[] = [
      glyph,
      Dom.el('span', { class: 'tm-task-title' }, `“${task.title}”`),
    ]
    if (task.hasCorrection) {
      headChildren.push(Dom.el('span', { class: 'tm-task-tag tm-bad' },
        Dom.el('span', { class: 'tm-dot bad' }),
        WORK_WORDS.tasks.correctionTag))
    }
    const first = task.events[0]
    if (first !== undefined) headChildren.push(Dom.el('span', { class: 'tm-task-when tm-muted' }, `${Format.dayTime(first.ts).replace(/ \d{2}:\d{2}$/, '')} · ${sessions.get(first.session_id) ?? 'Session 1'}`))
    headChildren.push(Dom.el('span', { class: 'tm-task-dur tm-muted' }, Format.duration(task.durationMs)))
    headChildren.push(Dom.el('span', { class: 'tm-task-count tm-muted' }, `${task.events.length} ${WORK_WORDS.tasks.eventWord(task.events.length)}`))
    if (task.failedCount > 0) {
      headChildren.push(Dom.el('span', { class: 'tm-task-failed tm-bad' }, `${task.failedCount} ${WORK_WORDS.tasks.failedSuffix}`))
    }

    const toggle = Dom.el('button', {
      type: 'button',
      class: 'tm-task-head',
      'data-control': 'task-toggle',
      'aria-expanded': 'false',
    }, ...headChildren)

    const body = Dom.el('div', { class: 'tm-task-events' })

    const sync = (): void => {
      const open = openKeys.has(task.key)
      toggle.setAttribute('aria-expanded', String(open))
      glyph.textContent = open ? '▾' : '▸'
      Dom.clear(body)
      if (!open) return

      const focused = focusMatcher !== null
      const showAll = !focused || showAllEventsFor.has(task.key) || task.events.length <= 6
      const relevant = focused ? task.events.filter(focusMatcher) : task.events
      const shownEvents = showAll ? task.events : (relevant.length > 0 ? relevant : task.events.slice(0, 6))

      for (const e of shownEvents) {
        const highlighted = focused && focusMatcher(e)
        body.appendChild(WorkTasksPage.renderEventRow(e, mapper, highlighted))
      }

      if (focused && shownEvents.length < task.events.length) {
        const moreBtn = Dom.el('button', { type: 'button', class: 'tm-btn-link tm-task-more' },
          `Show all ${task.events.length} steps in this task`)
        moreBtn.addEventListener('click', () => {
          showAllEventsFor.add(task.key)
          sync()
        })
        body.appendChild(moreBtn)
      }
    }

    toggle.addEventListener('click', () => {
      if (!openKeys.delete(task.key)) openKeys.add(task.key)
      sync()
    })

    sync()
    return Dom.el('div', { class: 'tm-task-row', 'data-task': task.key }, toggle, body)
  }

  private static renderEventRow(e: ProcessEvent, mapper: ActivityMapper, highlighted = false): HTMLElement {
    const mapped = mapper.map(e)
    const time = new Date(e.ts).toISOString().slice(11, 19)
    const cmd = [e.command_head, e.command_sub].filter(Boolean).join(' ')
    // a question lasts until your answer: say how long you took when it was a minute or more
    const waited = e.event_type === 'decision' && e.duration_ms >= 60_000 ? WORK_WORDS.tasks.answeredAfter(Format.duration(e.duration_ms)) : ''
    const detail = `${e.file_paths[0] ?? (cmd || e.intent || mapped.step)}${waited}`
    const status = e.friction_kind === 'retry'
      ? 'retry'
      : e.outcome.status === 'fail'
        ? 'fail'
        : e.outcome.status === 'ok'
          ? 'ok'
          : ''
    const statusCls = status === 'fail' ? 'tm-ev-status tm-bad' : status === 'ok' ? 'tm-ev-status tm-good' : 'tm-ev-status tm-warn'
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

  private static buildTasks(events: ProcessEvent[], fullLog: ProcessEvent[]): TaskGroup[] {
    const prompts = new Map<string, string>()
    for (const e of [...fullLog].sort((a, b) => a.ts - b.ts)) {
      const key = TaskTags.key(e)
      if (e.event_type === 'user_prompt' && e.intent !== '' && !prompts.has(key)) prompts.set(key, e.intent)
    }
    const groups = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const key = TaskTags.key(e)
      const list = groups.get(key)
      if (list) list.push(e)
      else groups.set(key, [e])
    }
    const out = [...groups].map(([key, list]): TaskGroup => {
      list.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
      const first = list[0]
      const last = list[list.length - 1]
      return {
        key,
        taskId: first.task_id,
        sessionId: first.session_id,
        title: prompts.get(key) ?? WORK_WORDS.tasks.noPrompt,
        events: list,
        hasCorrection: list.some((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction'),
        failedCount: list.filter((e) => e.outcome.status === 'fail').length,
        durationMs: Math.max(0, last.ts - first.ts),
      }
    })
    return out.sort((a, b) => a.events[0].ts - b.events[0].ts || (a.key < b.key ? -1 : 1))
  }

  private static findLoopTaskKeys(ctx: PageContext): Set<string> {
    const mapper = ActivityMapper.shared(ctx.data.config.mapping)
    const traces = TraceBuilder.build(ctx.events, 'task')
    const flags = LoopFlag.find({ traces, allEvents: ctx.events, mapper, config: ctx.data.config })
    return new Set(flags.map((f) => f.trace_id))
  }

  private static hasAfterCommit(task: TaskGroup): boolean {
    let sawCommit = false
    for (const e of task.events) {
      if (e.event_type === 'commit') {
        sawCommit = true
      } else if (sawCommit && (e.raw_tool === 'Edit' || e.raw_tool === 'Write' || e.outcome.status === 'fail')) {
        return true
      }
    }
    return false
  }

  private static normalizeFilter(raw: string | undefined): FilterId {
    if (!raw) return 'all'
    const v = raw.toLowerCase()
    if (v === 'prompt' || v === 'prompts') return 'prompts'
    if (v === 'correction' || v === 'corrections') return 'correction'
    if (v === 'fail' || v === 'failed' || v === 'failures') return 'failed'
    if (v === 'commit' || v === 'commits') return 'commit'
    if (v === 'decision' || v === 'decisions') return 'decision'
    if (v === 'agent' || v === 'agents') return 'agent'
    if (v === 'context_loss' || v === 'context-loss') return 'context_loss'
    if (v === 'loop' || v === 'after-commit' || v === 'friction') return v
    return 'all'
  }
}
