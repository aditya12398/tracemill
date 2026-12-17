import { GroupComparison, type CompareQuery, type Dimension, type GroupRow } from '../../../hooks/process/analysis/group-comparison'
import { TaskProfiler, type TaskProfile } from '../../../hooks/process/analysis/task-profiler'
import { CompareView } from './compare-view'
import { Dom } from './dom'
import type { ViewerData } from './graph-view'
import { SavedGroups } from './saved-groups'
import type { StatePatch, ViewState } from './state'

const NAMES: [Dimension, string][] = [['harness', 'Harness'], ['model', 'Model'], ['branch', 'Branch'], ['group', 'Saved group'], ['run', 'Run']]
/** the dimensions the one filter can narrow by; a saved group is not one of them */
const ONLY: Dimension[] = ['harness', 'model', 'branch', 'run']
const COLOURS = ['var(--node-outline)', 'var(--accent)', 'var(--warning)', 'var(--muted)', 'var(--ink)']
const TASKS_SHOWN = 3
const TEXT_MAX = 80
const BAR_MAX = 160
const DASH = '—'
const FEWEST = 'Green marks the fewest detours in a type.'
const LOOPS_ONLY = 'A side with no recorded stages shows no rework, and its detours count loops only, so nothing is marked green.'
const MODEL = /^claude-([a-z]+)-(\d+)-(\d+)/

/** the Compare tab's problem-type view: one row per type and side, figures from GroupComparison */
export class ProblemTypeView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const profiles = this.profiles()
    const groups = new SavedGroups(this.data.caseName ?? '').all()
    const query = { branches: this.data.sessionBranches ?? {}, groups }
    const offered = NAMES.filter(([dim]) => GroupComparison.choices(profiles, dim, query).length > 0)
    if (offered.length === 0) {
      into.appendChild(Dom.el('p', { class: 'empty' }, 'No tasks to compare.'))
      return
    }
    const by = offered.some(([dim]) => dim === this.state.compareBy) ? this.state.compareBy : offered[0]![0]
    const tooFew = this.data.config.thresholds.tooFew
    const only = this.only(profiles, by, query)
    const shape: CompareQuery = { by, only: only ?? undefined, ...query }
    const choices = GroupComparison.of(profiles, shape, tooFew).choices
    const sides = choices.filter((c) => this.state.compareSides.includes(c))
    const picked = sides.length > 0 ? sides : undefined
    const result = GroupComparison.of(profiles, { ...shape, sides: picked }, tooFew)

    const root = Dom.el('section', { class: 'compare-view' })
    into.appendChild(root)
    root.appendChild(this.controls(into, profiles, by, offered, choices, picked ?? choices, only))
    const headline = `Detours per task: ${result.rows.filter((r) => r.problem_class === 'all').map((r) => this.headlinePart(r, by)).join(', ')}.`
    const loops = result.rows.some((r) => r.loops_only) ? LOOPS_ONLY : FEWEST
    root.appendChild(Dom.el('p', { class: 'headline' }, headline))
    root.appendChild(Dom.el('p', { class: 'compare-legend' }, `All tasks count, finished or not. ${loops} A side with fewer than ${tooFew} tasks in a type shows “too few”.`))
    root.appendChild(this.table(into, profiles, by, result.rows, choices))
  }

  /** the valid `dim=value` filter, or null: a stale one, or one on the dimension compared by, is dropped */
  private only(profiles: TaskProfile[], by: Dimension, query: Pick<CompareQuery, 'branches' | 'groups'>): CompareQuery['only'] | null {
    const at = this.state.compareOnly.indexOf('=')
    if (at < 0) return null
    const dim = this.state.compareOnly.slice(0, at) as Dimension
    const value = this.state.compareOnly.slice(at + 1)
    if (!ONLY.includes(dim) || dim === by) return null
    return GroupComparison.choices(profiles, dim, query).includes(value) ? { dim, value } : null
  }

  /** the task profiles: the ones the viewer built, plus any for sessions it did not profile (a case given with --compare) */
  private profiles(): TaskProfile[] {
    const profiles = this.data.profiles ?? []
    const have = new Set(profiles.map((p) => p.session_id))
    const rest = this.data.events.filter((e) => !have.has(e.session_id))
    return [...profiles, ...(rest.length > 0 ? TaskProfiler.of(rest, this.data.config) : [])]
  }

  private controls(into: HTMLElement, profiles: TaskProfile[], by: Dimension, offered: [Dimension, string][], choices: string[], ticked: string[], only: CompareQuery['only'] | null): HTMLElement {
    const byEl = Dom.el('select', { 'data-control': 'by' }) as HTMLSelectElement
    for (const [dim, name] of offered) byEl.appendChild(Dom.el('option', { value: dim }, name))
    byEl.value = by
    byEl.addEventListener('change', () => this.update(into, { compareBy: byEl.value as Dimension, compareSides: [], compareOnly: '', compareOpen: null }))

    const sides = choices.map((side, i) => {
      const box = Dom.el('input', { type: 'checkbox', 'data-control': 'side', value: side, ...(ticked.includes(side) ? { checked: '' } : {}) }) as HTMLInputElement
      box.addEventListener('change', () => {
        const next = choices.filter((c) => (c === side ? box.checked : ticked.includes(c)))
        // the last side cannot be unticked: the table is redrawn as it was
        if (next.length === 0) return this.render(into)
        this.update(into, { compareSides: next.length === choices.length ? [] : next })
      })
      return Dom.el('label', { class: 'compare-pick' }, box, this.square(COLOURS[i % COLOURS.length]!), this.label(by, side))
    })

    const onlyEl = Dom.el('select', { 'data-control': 'only' }) as HTMLSelectElement
    onlyEl.appendChild(Dom.el('option', { value: '' }, 'Everything'))
    for (const dim of ONLY) {
      if (dim === by) continue
      const name = NAMES.find(([d]) => d === dim)![1]
      for (const value of GroupComparison.choices(profiles, dim, { branches: this.data.sessionBranches ?? {}, groups: new SavedGroups(this.data.caseName ?? '').all() })) {
        onlyEl.appendChild(Dom.el('option', { value: `${dim}=${value}` }, `${name}: ${this.label(dim, value)}`))
      }
    }
    onlyEl.value = only ? `${only.dim}=${only.value}` : ''
    onlyEl.addEventListener('change', () => this.update(into, { compareOnly: onlyEl.value }))

    return Dom.el('div', { class: 'compare-select' },
      Dom.el('span', { class: 'compare-muted' }, 'Compare'), byEl,
      Dom.el('span', { class: 'compare-muted' }, 'Sides'), ...sides,
      Dom.el('span', { class: 'compare-muted' }, 'Only'), onlyEl)
  }

  private table(into: HTMLElement, profiles: TaskProfile[], by: Dimension, rows: GroupRow[], choices: string[]): HTMLElement {
    const head = ['Type', NAMES.find(([d]) => d === by)![1], 'Tasks', 'Finished', 'Finish rate', 'Loops / task', 'Rework / task', 'Detours / task', 'Steps to finish']
    const max = Math.max(0, ...rows.map((r) => r.detours_per_task ?? 0))
    const byKey = new Map(profiles.map((p) => [p.key, p]))
    const body: HTMLElement[] = []
    let type: string | null = null
    for (const r of rows) {
      const colour = COLOURS[choices.indexOf(r.side) % COLOURS.length]!
      const key = `${r.side}\n${r.problem_class}`
      const open = this.state.compareOpen === key
      const start = r.problem_class !== type
      type = r.problem_class
      const cellsOut: HTMLElement[] = []
      // the cell stays when empty: without it the row's figures slide one column to the left
      const name = !start ? '' : r.problem_class === 'all' ? 'All types' : r.problem_class
      cellsOut.push(Dom.el('td', { class: r.problem_class === 'all' ? 'type all' : 'type' }, name))
      const toggle = Dom.el('button', { class: 'link', 'data-control': 'open' }, `${this.label(by, r.side)} ${open ? '▾' : '▸'}`)
      toggle.addEventListener('click', () => this.update(into, { compareOpen: open ? null : key, compareAllTasks: false }))
      cellsOut.push(Dom.el('td', {}, this.square(colour), toggle))
      cellsOut.push(Dom.el('td', {}, String(r.tasks)), Dom.el('td', {}, String(r.finished_tasks)))
      if (r.too_few) {
        cellsOut.push(Dom.el('td', { colspan: '5', class: 'compare-muted' }, 'too few'))
      } else {
        cellsOut.push(Dom.el('td', {}, `${Math.round(r.finish_rate! * 100)}%`))
        cellsOut.push(Dom.el('td', {}, (r.loops_per_task ?? 0).toFixed(2)))
        cellsOut.push(Dom.el('td', {}, r.rework_per_task === null ? DASH : r.rework_per_task.toFixed(2)))
        cellsOut.push(this.detours(r, max, colour))
        cellsOut.push(this.steps(r))
      }
      const trAttrs: Record<string, string> = start && body.length > 0 ? { class: 'type-start' } : {}
      const tr = Dom.el('tr', trAttrs, ...cellsOut)
      body.push(tr)
      if (open) {
        const all = r.keys.map((k) => byKey.get(k)).filter((p): p is TaskProfile => p !== undefined)
        body.push(this.openRow(into, all))
      }
    }
    return Dom.el('div', { class: 'compare-types-wrap' },
      Dom.el('table', { class: 'compare-types' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...head.map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...body)))
  }

  private detours(r: GroupRow, max: number, colour: string): HTMLElement {
    const value = r.detours_per_task ?? 0
    const shown = Dom.el('span', r.fewest ? { class: 'good' } : {}, value.toFixed(2))
    const kids: (HTMLElement | string)[] = [shown]
    if (r.loops_only) kids.push(Dom.el('span', { class: 'compare-muted' }, ' loops only'))
    if (max > 0 && value > 0) kids.push(Dom.el('span', { class: 'bar', style: `width: ${Math.round((value / max) * BAR_MAX)}px; background: ${colour}` }))
    return Dom.el('td', {}, ...kids)
  }

  private steps(r: GroupRow): HTMLElement {
    if (r.steps_to_finish === null) return Dom.el('td', {}, DASH)
    const n = r.finished_tasks
    const shown = Number.isInteger(r.steps_to_finish) ? String(r.steps_to_finish) : r.steps_to_finish.toFixed(1)
    return Dom.el('td', { title: `median of ${n} finished ${n === 1 ? 'task' : 'tasks'}` }, shown)
  }

  private openRow(into: HTMLElement, tasks: TaskProfile[]): HTMLElement {
    const all = this.state.compareAllTasks
    const shown = all ? tasks : tasks.slice(0, TASKS_SHOWN)
    const kids: HTMLElement[] = shown.map((p) => this.task(p))
    if (!all && tasks.length > TASKS_SHOWN) {
      const more = Dom.el('button', { class: 'link', 'data-control': 'all' }, `Show all ${tasks.length} tasks`)
      more.addEventListener('click', () => this.update(into, { compareAllTasks: true }))
      kids.push(more)
    }
    return Dom.el('tr', { class: 'compare-open' }, Dom.el('td', {}), Dom.el('td', { colspan: '8', class: 'compare-open-cell' }, ...kids))
  }

  private task(p: TaskProfile): HTMLElement {
    const request = p.request === '' ? '(no request)' : p.request.slice(0, TEXT_MAX)
    const result = [
      p.finished ? 'finished' : 'not finished',
      ...(p.loops > 0 ? [`${p.loops} ${p.loops === 1 ? 'loop' : 'loops'}`] : []),
      ...(p.rework > 0 ? [`${p.rework} rework`] : []),
      ...(p.steps !== null ? [`${p.steps} ${p.steps === 1 ? 'step' : 'steps'}`] : []),
    ].join(' · ')
    return Dom.el('div', { class: 'compare-task' },
      Dom.el('span', {}, request), ' ',
      Dom.el('span', { class: 'compare-muted' }, p.reason), ' ',
      Dom.el('span', { class: 'compare-muted' }, result))
  }

  private headlinePart(r: GroupRow, by: Dimension): string {
    const name = this.label(by, r.side)
    const n = `${r.tasks} ${r.tasks === 1 ? 'task' : 'tasks'}`
    return r.too_few ? `${name} too few (${n})` : `${name} ${r.detours_per_task!.toFixed(2)} over ${n}`
  }

  /** the side's name as the reader sees it: Sonnet 5.5, a run's label, else the value */
  private label(dim: Dimension, value: string): string {
    if (dim === 'model') {
      const m = MODEL.exec(value)
      if (m) return `${m[1]!.charAt(0).toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}`
    }
    if (dim === 'run') return CompareView.runs(this.data.events).find((r) => r.id === value)?.label ?? value
    return value
  }

  private square(colour: string): HTMLElement {
    return Dom.el('span', { class: 'compare-square', style: `background: ${colour}` })
  }

  private update(into: HTMLElement, patch: StatePatch): void {
    this.state.set(patch)
    this.render(into)
  }
}
