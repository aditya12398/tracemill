import { ModelName } from './model-name'
import { HarnessName } from './harness-name'
import { GroupComparison, type CompareQuery, type Dimension, type GroupRow } from '../../../hooks/process/analysis/group-comparison'
import { TaskProfiler, type TaskProfile } from '../../../hooks/process/analysis/task-profiler'
import { CompareView } from '../../viewer/client/compare-view'
import { Dom } from '../../viewer/client/dom'
import { SavedGroups } from '../../viewer/client/saved-groups'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { COMPARE_WORDS } from './words/compare-words'

interface SetupsState {
  by: Dimension
  sides: string[]
  only: string
  open: string | null
  allTasks: boolean
}

const SWATCH_COLORS = ['var(--bar-a, #cdbfa3)', 'var(--accent)', 'var(--warn)', 'var(--muted)', 'var(--ink)']
const TASKS_SHOWN = 3
const TEXT_MAX = 80
const BAR_MAX_PX = 160

/** Compare → Setups (Penpot board 19): problem-type comparison using GroupComparison. */
/** a green verdict needs this many tasks on each side; below it the difference may be chance */
const VERDICT_MIN = 20

export class CompareSetupsPage {
  private static readonly states = new WeakMap<object, SetupsState>()

  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    if (ctx.events.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, COMPARE_WORDS.emptyFilters))
      return
    }

    const st = CompareSetupsPage.getState(ctx.state)
    const profiles = TaskProfiler.of(ctx.events, ctx.data.config)
    const groups = new SavedGroups(ctx.data.caseName ?? '').all()
    const queryBase = { branches: ctx.data.sessionBranches ?? {}, groups }
    const offered = COMPARE_WORDS.setups.dimensions.filter(([dim]) => GroupComparison.choices(profiles, dim, queryBase).length > 0)

    if (offered.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, COMPARE_WORDS.setups.emptyTasks))
      return
    }

    const by = offered.some(([dim]) => dim === st.by) ? st.by : offered[0]![0]
    const tooFew = ctx.data.config.thresholds.tooFew
    const only = CompareSetupsPage.resolveOnly(st.only, profiles, by, queryBase)
    const shape: CompareQuery = { by, only: only ?? undefined, ...queryBase }
    const choices = GroupComparison.of(profiles, shape, tooFew).choices
    const validSides = choices.filter((c) => st.sides.includes(c))
    const picked = validSides.length > 0 ? validSides : undefined
    const result = GroupComparison.of(profiles, { ...shape, sides: picked }, tooFew)

    const root = Dom.el('section', { class: 'tm-compare-setups' })
    host.appendChild(root)

    root.appendChild(CompareSetupsPage.controls(host, ctx, st, profiles, by, offered, choices, picked ?? choices, only, queryBase))

    const allRows = result.rows.filter((r) => r.problem_class === 'all')
    const summaryText = `${COMPARE_WORDS.setups.summaryPrefix} ${allRows.map((r) => CompareSetupsPage.headlinePart(r, by, ctx)).join(', ')}.`
    // no verdict on small samples: say so, and that the sides did different kinds of task
    const fair = CompareSetupsPage.verdictTypes(result.rows).has('all')
    // one short sentence leads; with too few tasks the per-side figures and why sit under it
    root.appendChild(Dom.el('h2', { class: 'tm-page-h tm-h1', style: 'margin-top:16px;' }, fair ? summaryText : COMPARE_WORDS.setups.noVerdictHead))
    if (!fair) root.appendChild(Dom.el('p', { class: 'tm-page-sub' }, `${summaryText} ${COMPARE_WORDS.setups.noVerdict}`))

    const loopsOnly = result.rows.some((r) => r.loops_only)
    root.appendChild(Dom.el('p', { class: 'tm-page-sub' }, COMPARE_WORDS.setups.caption(loopsOnly, by, tooFew)))

    root.appendChild(CompareSetupsPage.table(host, ctx, st, profiles, by, result.rows, choices))
  }

  private static getState(key: object): SetupsState {
    let st = CompareSetupsPage.states.get(key)
    if (!st) {
      st = { by: 'model', sides: [], only: '', open: null, allTasks: false }
      CompareSetupsPage.states.set(key, st)
    }
    return st
  }

  private static resolveOnly(
    raw: string,
    profiles: TaskProfile[],
    by: Dimension,
    query: Pick<CompareQuery, 'branches' | 'groups'>,
  ): CompareQuery['only'] | null {
    const at = raw.indexOf('=')
    if (at < 0) return null
    const dim = raw.slice(0, at) as Dimension
    const value = raw.slice(at + 1)
    if (!COMPARE_WORDS.setups.onlyDimensions.includes(dim) || dim === by) return null
    return GroupComparison.choices(profiles, dim, query).includes(value) ? { dim, value } : null
  }

  private static controls(
    host: HTMLElement,
    ctx: PageContext,
    st: SetupsState,
    profiles: TaskProfile[],
    by: Dimension,
    offered: Array<[Dimension, string]>,
    choices: string[],
    ticked: string[],
    only: CompareQuery['only'] | null,
    queryBase: Pick<CompareQuery, 'branches' | 'groups'>,
  ): HTMLElement {
    const typeBtn = Dom.el('button', {
      type: 'button',
      class: 'tm-section-link active',
      'data-control': 'mode',
      value: 'type',
      'aria-pressed': 'true',
      style: 'background:none;border:0;border-bottom:2px solid var(--accent);cursor:pointer;font-family:inherit;padding:6px 0;',
    }, COMPARE_WORDS.setups.modeType)
    typeBtn.addEventListener('click', () => CompareSetupsPage.render(host, ctx))

    const stageBtn = Dom.el('button', {
      type: 'button',
      class: 'tm-section-link',
      'data-control': 'mode',
      value: 'stage',
      'aria-pressed': 'false',
      style: 'background:none;border:0;cursor:pointer;font-family:inherit;padding:6px 0;',
    }, COMPARE_WORDS.setups.modeStage)
    stageBtn.addEventListener('click', () => ctx.navigate(ReportRouter.link('compare', 'runs')))

    const modeSwitch = Dom.el('div', { class: 'tm-compare-mode-switch', style: 'display:inline-flex;gap:16px;align-items:center;' }, typeBtn, stageBtn)

    const byEl = Dom.el('select', { 'data-control': 'by', style: 'font:inherit;font-size:13px;background:var(--page);color:var(--ink);border:1px solid var(--hairline);border-radius:6px;padding:3px 6px;' }) as HTMLSelectElement
    for (const [dim, label] of offered) byEl.appendChild(Dom.el('option', { value: dim }, label))
    byEl.value = by
    byEl.addEventListener('change', () => {
      st.by = byEl.value as Dimension
      st.sides = []
      st.only = ''
      st.open = null
      st.allTasks = false
      CompareSetupsPage.render(host, ctx)
    })

    const sideChecks = choices.map((side, i) => {
      const box = Dom.el('input', {
        type: 'checkbox',
        'data-control': 'side',
        value: side,
        ...(ticked.includes(side) ? { checked: '' } : {}),
      }) as HTMLInputElement
      box.addEventListener('change', () => {
        const next = choices.filter((c) => (c === side ? box.checked : ticked.includes(c)))
        if (next.length === 0) {
          CompareSetupsPage.render(host, ctx)
          return
        }
        st.sides = next.length === choices.length ? [] : next
        CompareSetupsPage.render(host, ctx)
      })
      return Dom.el('label', { class: 'tm-compare-pick', style: 'display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;' },
        box,
        CompareSetupsPage.swatch(SWATCH_COLORS[i % SWATCH_COLORS.length]!),
        CompareSetupsPage.label(by, side, ctx))
    })

    const onlyEl = Dom.el('select', { 'data-control': 'only', style: 'font:inherit;font-size:13px;background:var(--page);color:var(--ink);border:1px solid var(--hairline);border-radius:6px;padding:3px 6px;' }) as HTMLSelectElement
    onlyEl.appendChild(Dom.el('option', { value: '' }, COMPARE_WORDS.setups.onlyEverything))
    for (const dim of COMPARE_WORDS.setups.onlyDimensions) {
      if (dim === by) continue
      const dimName = COMPARE_WORDS.setups.dimensions.find(([d]) => d === dim)![1]
      for (const value of GroupComparison.choices(profiles, dim, queryBase)) {
        onlyEl.appendChild(Dom.el('option', { value: `${dim}=${value}` }, `${dimName}: ${CompareSetupsPage.label(dim, value, ctx)}`))
      }
    }
    onlyEl.value = only ? `${only.dim}=${only.value}` : ''
    onlyEl.addEventListener('change', () => {
      st.only = onlyEl.value
      CompareSetupsPage.render(host, ctx)
    })

    return Dom.el('div', {
      class: 'tm-compare-controls',
      style: 'display:flex;flex-wrap:wrap;align-items:center;gap:14px 18px;padding-bottom:10px;border-bottom:1px solid var(--hairline);',
    },
    modeSwitch,
    Dom.el('span', { class: 'tm-muted', style: 'font-size:12px;' }, COMPARE_WORDS.setups.compareLabel),
    byEl,
    Dom.el('span', { class: 'tm-muted', style: 'font-size:12px;' }, COMPARE_WORDS.setups.sidesLabel),
    ...sideChecks,
    Dom.el('span', { class: 'tm-muted', style: 'font-size:12px;' }, COMPARE_WORDS.setups.onlyLabel),
    onlyEl)
  }

  private static table(
    host: HTMLElement,
    ctx: PageContext,
    st: SetupsState,
    profiles: TaskProfile[],
    by: Dimension,
    rows: GroupRow[],
    choices: string[],
  ): HTMLElement {
    const dimLabel = (COMPARE_WORDS.setups.dimensions.find(([d]) => d === by)?.[1] ?? by)
    const head = COMPARE_WORDS.setups.columns.map((h, i) => (i === 1 ? dimLabel : h))
    const maxDetours = Math.max(0, ...rows.map((r) => r.detours_per_task ?? 0))
    const verdictIn = CompareSetupsPage.verdictTypes(rows)
    const byKey = new Map(profiles.map((p) => [p.key, p]))
    const bodyRows: HTMLElement[] = []
    let currentType: string | null = null

    for (const r of rows) {
      const color = SWATCH_COLORS[choices.indexOf(r.side) % SWATCH_COLORS.length]!
      const key = `${r.side}\n${r.problem_class}`
      const isOpen = st.open === key
      const isStart = r.problem_class !== currentType
      currentType = r.problem_class

      // "general" is what the classifier gives a task no rule matched: shown as Other work, never folded away
      const typeLabel = !isStart ? '' : r.problem_class === 'all' ? COMPARE_WORDS.setups.allTypes : COMPARE_WORDS.setups.types[r.problem_class] ?? r.problem_class
      const cells: HTMLElement[] = [
        Dom.el('td', { style: r.problem_class === 'all' ? 'font-weight:700;' : 'font-weight:600;' }, typeLabel),
      ]

      const toggle = Dom.el('button', {
        type: 'button',
        class: 'tm-btn-link',
        'data-control': 'open',
        style: 'color:var(--ink);font-size:12px;',
      }, `${CompareSetupsPage.label(by, r.side, ctx)} ${isOpen ? '▾' : '▸'}`)
      toggle.addEventListener('click', () => {
        st.open = isOpen ? null : key
        st.allTasks = false
        CompareSetupsPage.render(host, ctx)
      })

      cells.push(Dom.el('td', {}, CompareSetupsPage.swatch(color), toggle))
      cells.push(Dom.el('td', { class: 'tm-mono' }, String(r.tasks)))
      cells.push(Dom.el('td', { class: 'tm-mono' }, String(r.finished_tasks)))

      if (r.too_few) {
        cells.push(Dom.el('td', { colspan: '5', class: 'tm-muted' }, COMPARE_WORDS.setups.tooFew))
      } else {
        cells.push(Dom.el('td', { class: 'tm-mono' }, `${Math.round(r.finish_rate! * 100)}%`))
        cells.push(Dom.el('td', { class: 'tm-mono' }, (r.loops_per_task ?? 0).toFixed(2)))
        cells.push(Dom.el('td', { class: 'tm-mono' }, r.rework_per_task === null ? COMPARE_WORDS.dash : r.rework_per_task.toFixed(2)))
        cells.push(CompareSetupsPage.detoursCell({ ...r, fewest: r.fewest && verdictIn.has(r.problem_class) }, maxDetours, color))
        cells.push(CompareSetupsPage.stepsCell(r))
      }

      bodyRows.push(Dom.el('tr', isStart && bodyRows.length > 0 ? { class: 'tm-type-start' } : {}, ...cells))

      if (isOpen) {
        const tasks = r.keys.map((k) => byKey.get(k)).filter((p): p is TaskProfile => p !== undefined)
        bodyRows.push(CompareSetupsPage.expandedRow(host, ctx, st, tasks))
      }
    }

    return Dom.el('div', { style: 'overflow-x:auto;' },
      Dom.el('table', { class: 'tm-table tm-setups-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...head.map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...bodyRows)))
  }

  private static detoursCell(r: GroupRow, max: number, color: string): HTMLElement {
    const val = r.detours_per_task ?? 0
    const cls = r.fewest ? 'tm-mono tm-good' : 'tm-mono'
    const numSpan = Dom.el('span', { class: cls, ...(r.fewest ? { style: 'font-weight:600;' } : {}) }, val.toFixed(2))
    const kids: Array<HTMLElement | string> = [numSpan]
    if (r.loops_only) kids.push(' ', Dom.el('span', { class: 'tm-muted' }, 'repeats only'))
    if (max > 0 && val > 0) {
      const w = Math.max(2, Math.round((val / max) * BAR_MAX_PX))
      // under VERDICT_MIN tasks the bar is a rough guide: hollow and grey, so it does not read as a result
      const firm = r.tasks >= VERDICT_MIN
      const fill = firm ? `background:${color};` : 'background:transparent;border:1px solid var(--muted);box-sizing:border-box;'
      kids.push(' ', Dom.el('span', {
        style: `display:inline-block;height:8px;width:${w}px;${fill}vertical-align:middle;border-radius:2px;`,
        ...(firm ? {} : { 'data-tentative': 'true', title: COMPARE_WORDS.setups.hollowTip }),
      }))
    }
    return Dom.el('td', {}, ...kids)
  }

  private static stepsCell(r: GroupRow): HTMLElement {
    if (r.steps_to_finish === null) return Dom.el('td', { class: 'tm-mono' }, COMPARE_WORDS.dash)
    const shown = Number.isInteger(r.steps_to_finish) ? String(r.steps_to_finish) : r.steps_to_finish.toFixed(1)
    const n = r.finished_tasks
    return Dom.el('td', { class: 'tm-mono', title: `median of ${n} finished ${n === 1 ? 'task' : 'tasks'}` }, shown)
  }

  private static expandedRow(host: HTMLElement, ctx: PageContext, st: SetupsState, tasks: TaskProfile[]): HTMLElement {
    const shown = st.allTasks ? tasks : tasks.slice(0, TASKS_SHOWN)
    const items: HTMLElement[] = shown.map((p) => CompareSetupsPage.taskItem(p))
    if (!st.allTasks && tasks.length > TASKS_SHOWN) {
      const more = Dom.el('button', { type: 'button', class: 'tm-btn-link', 'data-control': 'all', style: 'margin-top:6px;' },
        COMPARE_WORDS.setups.showAllTasks(tasks.length))
      more.addEventListener('click', () => {
        st.allTasks = true
        CompareSetupsPage.render(host, ctx)
      })
      items.push(more)
    }
    return Dom.el('tr', { class: 'tm-compare-open' },
      Dom.el('td', {}),
      Dom.el('td', { colspan: '8', style: 'background:var(--panel);padding:10px 14px;' }, ...items))
  }

  private static taskItem(p: TaskProfile): HTMLElement {
    const request = p.request === '' ? '(no request)' : p.request.slice(0, TEXT_MAX)
    const href = ReportRouter.link('work', 'tasks', undefined, { task: p.task_id })
    const summary = [
      p.finished ? 'finished' : 'not finished',
      ...(p.loops > 0 ? [`${p.loops} ${p.loops === 1 ? 'repeat' : 'repeats'}`] : []),
      ...(p.rework > 0 ? [`${p.rework} redone`] : []),
      ...(p.steps !== null ? [`${p.steps} ${p.steps === 1 ? 'step' : 'steps'}`] : []),
    ].join(' · ')
    return Dom.el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 16px;padding:4px 0;font-size:12px;' },
      Dom.el('a', { class: 'tm-btn-link', href, style: 'color:var(--ink);' }, request),
      Dom.el('span', { class: 'tm-muted' }, p.reason),
      Dom.el('span', { class: 'tm-muted' }, summary))
  }

  /** types where a green verdict is fair: every side with numbers has VERDICT_MIN tasks or more */
  static verdictTypes(rows: GroupRow[]): Set<string> {
    const out = new Set<string>()
    for (const type of new Set(rows.map((r) => r.problem_class))) {
      const sides = rows.filter((r) => r.problem_class === type && !r.too_few)
      if (sides.length >= 2 && sides.every((r) => r.tasks >= VERDICT_MIN)) out.add(type)
    }
    return out
  }

  private static headlinePart(r: GroupRow, by: Dimension, ctx: PageContext): string {
    const name = CompareSetupsPage.label(by, r.side, ctx)
    const n = `${r.tasks} ${r.tasks === 1 ? 'task' : 'tasks'}`
    return r.too_few ? `${name} too few (${n})` : `${name} ${r.detours_per_task!.toFixed(2)} over ${n}`
  }

  /** the name a person reads for a side: model and harness display names, run labels */
  static label(dim: Dimension, value: string, ctx: PageContext): string {
    if (dim === 'model') return ModelName.of(value)
    if (dim === 'harness') return HarnessName.of(value)
    if (dim === 'run') return CompareView.runs(ctx.events).find((r) => r.id === value)?.label ?? value
    return value
  }

  private static swatch(color: string): HTMLElement {
    return Dom.el('span', { style: `display:inline-block;width:10px;height:10px;border-radius:2px;background:${color};margin-right:6px;vertical-align:middle;` })
  }
}
