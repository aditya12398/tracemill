import { Dom } from './dom'
import { GraphView, type ViewerData } from './graph-view'
import { Router } from './router'
import type { ViewState } from './state'
import { TAGS, TaskTags, type Tag } from '../../../hooks/process/analysis/task-tags'
import type { ProcessEvent } from '../../../hooks/process/event'

const PAGE = 40
const EVENT_PAGE = 100
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** the tags worth seeing on a task's own line; the rest are in the filters */
const MARKS: Tag[] = ['correction', 'failed', 'blocked', 'commit', 'decision', 'agent', 'context_loss']

interface Task { key: string; session: string; events: ProcessEvent[]; title: string }

/** The log read in order: one line per task, its events behind a click. */
export class TimelineView {
  private shown = PAGE
  private focused: HTMLElement | null = null

  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const tasks = TimelineView.tasks(this.data.events, this.data.log ?? this.data.events)
    const box = Dom.el('input', { type: 'search', class: 'task-search', 'data-control': 'search', placeholder: 'Search prompts, commands and files', 'aria-label': 'Search' }) as HTMLInputElement
    box.value = this.state.search
    const count = Dom.el('span', { class: 'muted-note' })
    const list = Dom.el('div', { class: 'tasks' })
    const focus = this.state.focusTask
    const draw = (): void => {
      Dom.clear(list)
      const found = TimelineView.matching(tasks, this.state.search)
      count.textContent = `${found.length === tasks.length ? '' : `${found.length} of `}${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} · times in UTC`
      if (found.length === 0) {
        list.appendChild(Dom.el('p', { class: 'empty' }, 'No tasks match that search.'))
        return
      }
      let session = ''
      for (const task of found.slice(0, this.shown)) {
        if (task.session !== session) {
          session = task.session
          list.appendChild(this.heading(task))
        }
        const row = this.row(task)
        if (task.key === focus) this.focused = row
        list.appendChild(row)
      }
      const left = found.length - this.shown
      if (left > 0) {
        const more = Dom.el('button', { type: 'button', class: 'link', 'data-control': 'more-tasks' }, `Show ${Math.min(PAGE, left)} more (${left} left)`)
        more.addEventListener('click', () => {
          this.shown += PAGE
          draw()
        })
        list.appendChild(more)
      }
    }
    box.addEventListener('input', () => {
      this.state.search = box.value
      this.shown = PAGE
      draw()
    })
    into.appendChild(Dom.el('section', { class: 'timeline-view' }, Dom.el('div', { class: 'timeline-top' }, box, count), list))
    this.state.focusTask = null
    const at = focus === null ? -1 : TimelineView.matching(tasks, this.state.search).findIndex((t) => t.key === focus)
    this.shown = Math.max(PAGE, at + 1)
    draw()
    if (at >= 0) this.focused?.scrollIntoView?.({ block: 'center' })
  }

  private heading(task: Task): HTMLElement {
    const day = new Date(task.events[0].ts)
    const name = this.data.sessionNames?.[task.session] ?? `Session ${task.session.slice(0, 8)}`
    return Dom.el('h2', { class: 'session-head' }, `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} · ${name}`)
  }

  private row(task: Task): HTMLElement {
    const failed = task.events.filter((e) => e.outcome.status === 'fail').length
    const tags = new Set(task.events.flatMap((e) => TaskTags.of(e)))
    const label = new Map(TAGS)
    const marks = MARKS.filter((t) => tags.has(t)).map((t) => Dom.el('span', { class: `tag tag-${t}` }, label.get(t)!))
    const head = Dom.el('button', { type: 'button', class: 'task-head' },
      Dom.el('span', { class: 'task-time num' }, TimelineView.clock(task.events[0].ts)),
      Dom.el('span', { class: 'task-title' }, task.title),
      Dom.el('span', { class: 'task-marks' }, ...marks),
      Dom.el('span', { class: 'task-count num' }, `${task.events.length} ${task.events.length === 1 ? 'event' : 'events'}${failed ? ` · ✕ ${failed}` : ''}`))
    const body = Dom.el('div', { class: 'task-events' })
    let limit = EVENT_PAGE
    const fill = (): void => {
      Dom.clear(body)
      const open = this.state.openTasks.has(task.key)
      head.setAttribute('aria-expanded', String(open))
      if (!open) return
      for (const e of task.events.slice(0, limit)) body.appendChild(TimelineView.event(e))
      if (task.events.length > limit) {
        const all = Dom.el('button', { type: 'button', class: 'link' }, `Show all ${task.events.length} events`)
        all.addEventListener('click', () => {
          limit = task.events.length
          fill()
        })
        body.appendChild(all)
      }
    }
    head.addEventListener('click', () => {
      if (!this.state.openTasks.delete(task.key)) this.state.openTasks.add(task.key)
      fill()
    })
    fill()
    return Dom.el('div', { class: 'task' }, head, body)
  }

  private static event(e: ProcessEvent): HTMLElement {
    const tool = [e.raw_tool, e.command_head, e.command_sub].filter(Boolean).join(' ')
    const what = e.intent || tool
    const took = e.duration_ms >= 1 ? GraphView.duration(e.duration_ms) : ''
    return Dom.el('a', { class: e.outcome.status === 'fail' ? 'task-event failed' : 'task-event', href: Router.link('event', e.id) },
      Dom.el('span', { class: 'num' }, TimelineView.clock(e.ts)),
      Dom.el('span', { class: 'task-kind' }, TimelineView.kind(e)),
      Dom.el('span', { class: 'task-what' }, what),
      Dom.el('span', { class: 'num' }, `${e.outcome.status === 'fail' ? '✕ ' : ''}${took}`))
  }

  private static kind(e: ProcessEvent): string {
    if (e.event_type === 'tool_call') return e.raw_tool
    const words = GraphView.words(e.event_type === 'user_prompt' ? 'prompt' : e.event_type === 'model_turn' ? 'reply' : e.event_type)
    return words.charAt(0).toUpperCase() + words.slice(1)
  }

  /** titles come from the whole log: a filter may leave a task's prompt out */
  private static tasks(events: ProcessEvent[], log: ProcessEvent[]): Task[] {
    const prompts = new Map<string, string>()
    for (const e of [...log].sort((a, b) => a.ts - b.ts)) {
      if (e.event_type === 'user_prompt' && e.intent !== '' && !prompts.has(TaskTags.key(e))) prompts.set(TaskTags.key(e), e.intent)
    }
    const byKey = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const key = TaskTags.key(e)
      const have = byKey.get(key)
      if (have) have.push(e)
      else byKey.set(key, [e])
    }
    const tasks = [...byKey].map(([key, list]): Task => {
      list.sort((a, b) => a.ts - b.ts)
      return { key, session: list[0].session_id, events: list, title: prompts.get(key) ?? 'Work with no prompt recorded' }
    })
    // sessions in the order they began, each session's tasks in order, so that one that ran beside another stays whole
    const began = new Map<string, number>()
    for (const t of tasks) began.set(t.session, Math.min(began.get(t.session) ?? Infinity, t.events[0].ts))
    return tasks.sort((a, b) => began.get(a.session)! - began.get(b.session)! || a.session.localeCompare(b.session) || a.events[0].ts - b.events[0].ts)
  }

  private static matching(tasks: Task[], search: string): Task[] {
    const needle = search.trim().toLowerCase()
    if (needle === '') return tasks
    return tasks.filter((t) => t.events.some((e) =>
      [e.intent, e.raw_tool, `${e.command_head} ${e.command_sub}`, ...e.file_paths].some((s) => s.toLowerCase().includes(needle))))
  }

  private static clock(ts: number): string {
    return new Date(ts).toISOString().slice(11, 16)
  }
}
