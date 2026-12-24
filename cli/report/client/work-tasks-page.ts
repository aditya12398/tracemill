import { ActivityMapper } from '../../../hooks/process/activity-map'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { FactsView } from './facts-view'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { SidePanel } from './ui/side-panel'
import { AnswerHead } from './ui/templates/answer-head'
import { BrowsePage } from './ui/templates/browse-page'
import { ListMemory } from './ui/templates/list-memory'
import type { AnswerSpec, BrowseGroup, StoryItem } from './ui/templates/template-types'
import { WorkTasksDetail } from './work-tasks-detail'
import { WorkTasksFilter, type PillId } from './work-tasks-filter'
import { WorkTasksIndex, type TaskGroup } from './work-tasks-index'
import { PAGE_WORDS } from './words/page-words'
import { WORK_WORDS } from './words/work-words'

const W = WORK_WORDS.tasks

/** Work > Tasks: sessions and their tasks on the left, the picked task on the right. */
export class WorkTasksPage {
  /** the task last picked under an address, so a redraw keeps it */
  private static readonly picks = new WeakMap<object, { at: string; key: string }>()

  static render(host: HTMLElement, ctx: PageContext): void {
    const query = ctx.route.query ?? {}
    if (query.event) {
      ctx.navigate(ReportRouter.link('work', 'event', query.event))
      return
    }

    const mapper = ActivityMapper.shared(ctx.data.config.mapping)
    const tasks = WorkTasksIndex.tasks(ctx.events, ctx.data.events)
    const byKey = new Map(tasks.map((t) => [t.key, t]))
    const sessions = WorkTasksIndex.sessions(tasks, ctx.events, ctx.data.sessionNames)
    const sessionById = new Map(sessions.map((s) => [s.id, s]))
    const filter = new WorkTasksFilter(ctx)
    const answer: AnswerSpec = { question: W.question, answer: WorkTasksPage.answer(ctx), numbers: [] }
    const at = JSON.stringify(Object.entries(query).filter(([name]) => name !== 'more'))
    const saved = WorkTasksPage.picks.get(ctx.data)
    let picked = saved?.at === at ? saved.key : ''
    const whole = new Set<string>()
    const memoryKey = ListMemory.key()
    const body = Dom.el('div', { class: 'tm-tasks-body' })
    const contextBar = Dom.el('div', { class: 'tm-tasks-context' })

    const pills = new Map<PillId, HTMLElement>()
    const pillRow = Dom.el('div', { class: 'tm-work-pills', role: 'group', 'aria-label': W.filtersLabel })
    for (const def of WorkTasksFilter.PILLS) {
      const count = ctx.events.filter(def.match).length
      const btn = Dom.el('button', { type: 'button', class: 'tm-work-pill', 'data-filter': def.id }, `${def.label} ${Format.thousands(count)}`)
      btn.addEventListener('click', () => {
        filter.active = def.id
        draw()
      })
      pills.set(def.id, btn)
      pillRow.appendChild(btn)
    }

    const search = Dom.el('input', {
      type: 'search',
      class: 'tm-task-search',
      'data-control': 'task-search',
      placeholder: W.searchPlaceholder,
      'aria-label': W.searchPlaceholder,
    }) as HTMLInputElement
    search.value = filter.search
    search.addEventListener('input', () => {
      filter.search = search.value
      draw()
    })

    const clear = (): void => {
      filter.clear()
      search.value = ''
      draw()
    }

    const drawContext = (matched: number): void => {
      Dom.clear(contextBar)
      const parts = filter.context()
      if (parts.length === 0) {
        contextBar.setAttribute('hidden', '')
        return
      }
      contextBar.removeAttribute('hidden')
      const button = Dom.el('button', { type: 'button', class: 'tm-btn-link', 'data-control': 'clear-context' }, W.clearContext)
      button.addEventListener('click', clear)
      contextBar.appendChild(Dom.el('span', { class: 'tm-dot accent', 'aria-hidden': 'true' }))
      contextBar.appendChild(Dom.el('span', {}, W.showing(matched, parts.join(' · '), filter.matcher() !== null)))
      contextBar.appendChild(button)
    }

    const draw = (): void => {
      for (const [id, btn] of pills) {
        const on = filter.active === id
        btn.setAttribute('class', on ? 'tm-work-pill active' : 'tm-work-pill')
        btn.setAttribute('aria-pressed', String(on))
      }
      const matched = tasks.filter((t) => filter.matches(t))
      drawContext(matched.length)
      Dom.clear(body)
      if (matched.length === 0) {
        const button = Dom.el('button', { type: 'button', class: 'tm-btn-subtle', 'data-control': 'clear-filter' }, W.clearFilter)
        button.addEventListener('click', clear)
        body.appendChild(Dom.el('div', { class: 'tm-empty-note' }, Dom.el('span', {}, `${W.emptyFilter} `), button))
        return
      }

      const shown = new Set(matched.map((t) => t.key))
      // the newest task with a failure, else the newest task
      if (!shown.has(picked)) picked = ([...matched].reverse().find((t) => t.failedCount > 0) ?? matched[matched.length - 1]).key
      const matcher = filter.matcher()
      const memory = ListMemory.of(memoryKey)
      const groups: BrowseGroup[] = sessions
        .map((s) => ({
          key: s.id,
          tag: s.name,
          tone: 'plain' as const,
          items: s.tasks.filter((t) => shown.has(t.key)).map((t): StoryItem => ({ id: t.key, title: t.title, meta: WorkTasksPage.clock(t.started), tone: 'plain' })),
        }))
        .filter((g) => g.items.length > 0)

      let current: HTMLElement | null = null
      const detailOf = (key: string): HTMLElement => {
        const task = byKey.get(key)!
        return WorkTasksDetail.render({ task, session: sessionById.get(task.sessionId)!.name, mapper, matcher, whole, limits: memory.limits })
      }
      const pick = (key: string, row: HTMLElement): void => {
        picked = key
        WorkTasksPage.picks.set(ctx.data, { at, key })
        if (current) WorkTasksPage.mark(current, false)
        WorkTasksPage.mark(row, true)
        current = row
        Dom.clear(columns.detail)
        columns.detail.appendChild(detailOf(key))
      }
      const columns = BrowsePage.columns({
        answer,
        groups,
        lazy: true,
        selectedId: picked,
        renderDetail: detailOf,
        linkFor: () => '',
        groupHead: (group) => {
          const session = sessionById.get(group.key!)!
          return [
            Dom.el('span', { class: 'tm-t3-tag tm-wrap' }, session.name),
            Dom.el('span', { class: 'tm-tasks-date' }, Format.dayTime(session.latest).replace(/ \d{2}:\d{2}$/, '')),
            Dom.el('span', { class: 'tm-t3-count' }, W.taskCount(group.items.length, session.tasks.length)),
          ]
        },
        row: (item, selected) => {
          const row = WorkTasksPage.row(byKey.get(item.id)!, item.meta)
          WorkTasksPage.mark(row, selected)
          if (selected) current = row
          row.addEventListener('click', () => pick(item.id, row))
          return row
        },
      })
      body.appendChild(columns.element)
      ListMemory.follow(memoryKey, columns.list, columns.selectedRow)
    }

    const head = AnswerHead.render(answer)
    head[0]!.appendChild(SidePanel.trigger('how', W.howLink, () => ({ title: W.howTitle, body: Dom.el('p', {}, W.footerHint) })))
    host.appendChild(Dom.el('div', { class: 'tm-t3-page tm-locked tm-tasks' },
      ...head,
      Dom.el('div', { class: 'tm-tasks-toolbar' }, pillRow, search),
      contextBar,
      body))
    draw()
  }

  private static answer(ctx: PageContext): string {
    const facts = FactsView.of(ctx)
    const tasks = facts.get('tasks.all')!.value ?? 0
    const sessions = facts.get('sessions.all')!.value ?? 0
    const finished = facts.get('tasks.finished')!.value
    return finished === null ? W.answer(tasks, sessions) : W.answerFinished(Format.thousands(finished), tasks, sessions)
  }

  private static row(task: TaskGroup, time: string): HTMLElement {
    return Dom.el('button', { type: 'button', 'data-control': 'task-pick', 'data-task': task.key },
      Dom.el('span', { class: 'tm-task-time' }, time),
      Dom.el('span', { class: 'tm-t3-title tm-wrap' }, task.title),
      ...(task.hasCorrection
        ? [Dom.el('span', { class: 'tm-task-tag tm-bad' }, Dom.el('span', { class: 'tm-dot bad', 'aria-hidden': 'true' }), W.correctionTag)]
        : []),
      ...(task.failedCount > 0 ? [Dom.el('span', { class: 'tm-task-failed tm-bad' }, `${task.failedCount} ${W.failedSuffix}`)] : []),
      Dom.el('span', { class: 'tm-task-dur' }, task.durationMs === null ? PAGE_WORDS.notMeasured : Format.duration(task.durationMs)))
  }

  private static mark(row: HTMLElement, selected: boolean): void {
    row.setAttribute('class', selected ? 'tm-t3-item tm-task-row selected' : 'tm-t3-item tm-task-row')
    row.setAttribute('aria-current', String(selected))
  }

  private static clock(ts: number): string {
    return new Date(ts).toISOString().slice(11, 16)
  }
}
