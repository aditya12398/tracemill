import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison, type FlagInputBase, type RunExtras, type RunSummary } from '../../../hooks/process/analysis/comparison'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { StageInferrer } from '../../../hooks/process/stages/stage-inferrer'
import { CompareView } from '../../viewer/client/compare-view'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { SavedGroups } from '../../viewer/client/saved-groups'
import { BeforeAfterModel, type Measured, type MeasureRow, type SideFigures } from './before-after-model'
import { AnswerHeader } from './ui/answer-header'
import { EmptyState } from './ui/empty-state'
import { NextLink } from './ui/next-link'
import { ReportRouter } from './report-router'
import { SessionName } from './session-name'
import { ComparePage } from './ui/templates/compare-page'
import { CompareRows, type CompareInput, type CompareRow, type Tally } from './compare/compare-rows'
import { PerTaskPane, type PaneSide } from './compare/per-task-pane'
import { SideSignals } from './compare/side-signals'
import { ScoreTokensPane } from './compare/score-tokens-pane'
import { COMPARE_BOARD_WORDS as B } from './words/compare-board-words'
import type { PageContext } from './page-registry'
import type { CompareSide } from './ui/templates/template-types'
import { COMPARE_WORDS } from './words/compare-words'
import { RUNS_V093_WORDS as W } from './words/runs-v093-words'

type CompareBy = 'session' | 'week' | 'branch' | 'model'
type PaneTab = 'perTask' | 'score'

interface RunsState {
  a: string | null
  b: string | null
  by: CompareBy
  row: CompareRow['id']
  tab: PaneTab
}

interface Choice {
  id: string
  label: string
  sessions?: Set<string>
  heading?: string
  fromOther?: boolean
}

interface Side {
  summary: RunSummary
  extras: RunExtras
}

interface StageCell {
  ms: number
  output: number
  loops: number
}

interface Change {
  text: string
  tone: 'good' | 'bad' | 'same' | ''
}

const NO_CHANGE_PCT = 5
const COLOR_A = 'var(--bar-a, #cdbfa3)'
const COLOR_B = 'var(--accent)'
const COMPARE_BY: CompareBy[] = ['session', 'week', 'branch', 'model']

/** Compare → Before and after (board 5): rows where right is better, two views on the right. */
export class CompareRunsPage {
  private static readonly states = new WeakMap<object, RunsState>()

  static render(host: HTMLElement, ctx: PageContext): void {
    Dom.clear(host)
    if (ctx.events.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, COMPARE_WORDS.emptyFilters))
      return
    }

    const { combined, otherRunIds } = CompareRunsPage.combineEvents(ctx)
    const distinctSessions = new Set(combined.map((e) => e.session_id))
    const hasOther = (ctx.data.other?.events.length ?? 0) > 0
    if (distinctSessions.size < 2 && !hasOther) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, COMPARE_WORDS.runs.singleSession(ctx.data.caseName)))
      return
    }

    const st = CompareRunsPage.getState(ctx.state)
    const options = COMPARE_BY.filter((by) => by !== 'model' || CompareRunsPage.modelOf(combined).size > 0)
    if (!options.includes(st.by)) st.by = 'session'
    const choices = CompareRunsPage.choicesFor(st.by, combined, otherRunIds, ctx)

    // a before and after only when another harness's run is loaded beside this one; else two stretches of work
    const question = hasOther ? W.question : W.questionPlain
    const root = Dom.el('section', { class: 'tm-compare-runs' })
    host.appendChild(root)

    if (choices.length < 2) {
      root.appendChild(AnswerHeader.render({ question, headline: W.headline.notEnough, sub: W.subEarly }))
      root.appendChild(CompareRunsPage.byRow(host, ctx, st, options))
      root.appendChild(Dom.el('p', { class: 'tm-empty-note' },
        st.by === 'session' ? COMPARE_WORDS.runs.singleSession(ctx.data.caseName) : W.singleOption(W.by[st.by])))
      return
    }

    const [firstA, firstB] = CompareRunsPage.defaultPair(choices, combined)
    const idA = choices.some((c) => c.id === st.a) ? st.a! : firstA
    const idB = choices.some((c) => c.id === st.b) ? st.b! : firstB
    const choiceA = choices.find((c) => c.id === idA)!
    const choiceB = choices.find((c) => c.id === idB)!
    const order = StageInferrer.order(ctx.data.config)

    if (idA === idB) {
      root.appendChild(AnswerHeader.render({ question, headline: W.pickDifferent, sub: W.sub }))
      root.appendChild(CompareRunsPage.byRow(host, ctx, st, options))
      root.appendChild(Dom.el('div', { class: 'tm-t4-sides' }, ...CompareRunsPage.picker(host, ctx, st, choices, idA, idB, [CompareRunsPage.eventsFor(combined, choiceA), CompareRunsPage.eventsFor(combined, choiceB)])
        .map((side) => side.control!)))
      return
    }

    const input: FlagInputBase = { mapper: ActivityMapper.shared(ctx.data.config.mapping), config: ctx.data.config }
    const eventsA = CompareRunsPage.eventsFor(combined, choiceA)
    const eventsB = CompareRunsPage.eventsFor(combined, choiceB)
    const figA = BeforeAfterModel.figures(eventsA, ctx.data.config)
    const figB = BeforeAfterModel.figures(eventsB, ctx.data.config)
    const ranged = BeforeAfterModel.withRanges(BeforeAfterModel.rows(figA, figB), BeforeAfterModel.ranges(eventsA, ctx.data.config), BeforeAfterModel.ranges(eventsB, ctx.data.config))
    const enough = BeforeAfterModel.enough(figA, figB)
    const sideA: Side = { summary: RunComparison.summarize(eventsA, choiceA.id, input), extras: RunComparison.extras(eventsA, choiceA.id, input) }
    const sideB: Side = { summary: RunComparison.summarize(eventsB, choiceB.id, input), extras: RunComparison.extras(eventsB, choiceB.id, input) }
    const compared: [CompareInput, CompareInput] = [
      { figures: figA, score: CompareRunsPage.scoreOf(ctx, choiceA), ...SideSignals.of(eventsA) },
      { figures: figB, score: CompareRunsPage.scoreOf(ctx, choiceB), ...SideSignals.of(eventsB) },
    ]
    const rows = CompareRows.of(...compared)

    const unitsA = CompareRunsPage.units(eventsA)
    const unitsB = CompareRunsPage.units(eventsB)
    const main: HTMLElement[] = []
    const picks = CompareRunsPage.picker(host, ctx, st, choices, idA, idB, [eventsA, eventsB])

    let pane: ((row: CompareRow['id']) => void) | null = null
    const aside = CompareRunsPage.aside(ctx, st, rows, [
      { name: choiceA.label, events: eventsA, session: CompareRunsPage.sessionOf(choiceA), otherRun: choiceA.fromOther === true },
      { name: choiceB.label, events: eventsB, session: CompareRunsPage.sessionOf(choiceB), otherRun: choiceB.fromOther === true },
    ], enough, (show) => { pane = show })
    aside.appendChild(Dom.el('div', { class: 'tm-cmp-care' },
      Dom.el('h3', {}, B.care.title),
      Dom.el('p', {}, (hasOther ? B.care.other : B.care.noChange)(unitsA.count, unitsB.count, unitsA.unit))))

    if (enough) {
      main.push(CompareRunsPage.tallyRow(CompareRows.tally(rows)))
      main.push(CompareRunsPage.chart(rows, choiceA.label, st, (id) => pane?.(id)))
    } else {
      main.push(EmptyState.render({ title: W.tooEarly.title, body: W.tooEarly.body(figA.tasks, figB.tasks), hint: W.tooEarly.hint }))
      main.push(CompareRunsPage.plainTable(ranged, figA.measured, figB.measured))
    }

    ComparePage.render(root, {
      answer: {
        question,
        answer: enough ? CompareRows.answer(rows, choiceA.label, choiceB.label) : W.headline.notEnough,
        numbers: [],
        more: { id: 'compare-rows', title: B.rowsMeans, body: () => CompareRunsPage.method(rows, ranged, sideA, sideB, order, enough, hasOther) },
      },
      above: CompareRunsPage.byRow(host, ctx, st, options),
      sides: picks,
      rows: main,
      aside,
    })

    root.appendChild(Dom.el('p', { class: 'tm-runs-links' },
      Dom.el('a', { class: 'tm-runs-link', href: ReportRouter.link('compare', 'setups') }, `${W.setupsLink} ›`)))
    root.appendChild(NextLink.row(
      NextLink.render(W.nextCost.question, W.nextCost.label, ReportRouter.link('work', 'cost')),
      NextLink.render((hasOther ? W.nextCauses : W.nextCausesPlain).question, W.nextCauses.label, ReportRouter.link('problems', 'mistakes'))))
  }

  /** the one session a side is, when it is one */
  private static sessionOf(choice: Choice): string | null {
    return choice.sessions?.size === 1 ? [...choice.sessions][0]! : null
  }

  /** the report scorer's result for a side; a group of sessions has none of its own */
  private static scoreOf(ctx: PageContext, choice: Choice): CompareInput['score'] {
    const session = CompareRunsPage.sessionOf(choice)
    return session === null ? null : ctx.data.scoresByScope.session[session] ?? null
  }

  /** the side panel: what each row means, the ranges and the stage table */
  private static method(rows: CompareRow[], ranged: MeasureRow[], a: Side, b: Side, order: string[], enough: boolean, hasOther: boolean): HTMLElement {
    const body = Dom.el('div', {})
    for (const r of rows) body.appendChild(Dom.el('p', {}, Dom.el('strong', {}, `${r.label}. `), r.hint))
    body.appendChild(Dom.el('p', {}, B.thinHint))
    if (!hasOther) body.appendChild(Dom.el('p', {}, W.plainNote))
    if (enough) body.appendChild(CompareRunsPage.rowsTable(ranged))
    body.appendChild(Dom.el('h3', { class: 'tm-runs-h' }, W.stagesHeading))
    body.appendChild(Dom.el('details', { class: 'tm-details' },
      Dom.el('summary', { class: 'tm-btn-link' }, COMPARE_WORDS.runs.exactSummary),
      CompareRunsPage.exactStageTable(a, b, order),
      Dom.el('p', { class: 'tm-muted tm-cmp-note' }, COMPARE_WORDS.runs.exactLegend)))
    return body
  }

  private static tallyRow(tally: Tally): HTMLElement {
    const item = (kind: 'better' | 'worse' | 'same' | 'missing'): HTMLElement =>
      Dom.el('span', { class: `tm-cmp-count ${kind}`, title: B.tallyHint[kind] },
        Dom.el('span', { class: 'tm-num' }, String(tally[kind])), ' ', Dom.el('span', {}, B[kind]))
    const row = Dom.el('p', { class: 'tm-cmp-tally' }, item('better'), ' · ', item('worse'), ' · ', item('same'), ' · ', item('missing'))
    if (tally.thin > 0) row.appendChild(Dom.el('span', { class: 'tm-cmp-thin-count', title: B.thinHint }, B.thin(tally.thin)))
    return row
  }

  private static chart(rows: CompareRow[], nameA: string, st: RunsState, pick: (id: CompareRow['id']) => void): HTMLElement {
    const root = Dom.el('div', { class: 'tm-cmp-chart' },
      Dom.el('p', { class: 'tm-cmp-axis-title' }, B.axis(nameA)),
      Dom.el('div', { class: 'tm-cmp-line tm-cmp-headings', 'aria-hidden': 'true' },
        Dom.el('span', {}), Dom.el('span', { class: 'tm-cmp-a' }, W.sideAName), Dom.el('span', { class: 'tm-cmp-b' }, W.sideBName),
        Dom.el('span', { class: 'tm-cmp-ends' }, Dom.el('span', { class: 'tm-bad' }, B.worse), Dom.el('span', { class: 'tm-good' }, B.better))))
    const buttons: { button: HTMLElement; base: string }[] = []
    for (const group of ['down', 'up'] as const) {
      // a row of its own, so the axis runs on past the group's name
      root.appendChild(Dom.el('div', { class: 'tm-cmp-line tm-cmp-group-line' },
        Dom.el('h3', { class: 'tm-cmp-group' }, B[group]),
        Dom.el('span', { class: 'tm-cmp-plot', 'aria-hidden': 'true' },
          Dom.el('span', { class: 'tm-cmp-half worse' }), Dom.el('span', { class: 'tm-cmp-half better' }))))
      for (const r of rows.filter((row) => row.group === group)) {
        const base = ['tm-cmp-line tm-cmp-row', r.verdict, r.thin ? 'thin' : ''].filter(Boolean).join(' ')
        const button = Dom.el('button', {
          type: 'button',
          class: r.id === st.row ? `${base} selected` : base,
          'data-row': r.id,
          'aria-pressed': String(r.id === st.row),
          title: r.hint,
        }, Dom.el('span', { class: 'tm-cmp-label' }, r.label))
        if (r.aText === B.missing && r.bText === B.missing) {
          button.appendChild(Dom.el('span', { class: 'tm-cmp-a tm-cmp-both' }, B.missing))
        } else {
          const value = (side: 'a' | 'b', text: string, i: number): HTMLElement =>
            Dom.el('span', { class: `tm-cmp-${side}`, ...(r.over ? { title: r.over[i]! } : {}) }, text)
          button.appendChild(value('a', r.aText, 0))
          button.appendChild(value('b', r.bText, 1))
        }
        button.appendChild(CompareRunsPage.bar(r))
        button.addEventListener('click', () => {
          st.row = r.id
          for (const other of buttons) {
            const on = other.button === button
            other.button.setAttribute('aria-pressed', String(on))
            other.button.setAttribute('class', on ? `${other.base} selected` : other.base)
          }
          pick(r.id)
        })
        buttons.push({ button, base })
        root.appendChild(button)
      }
    }
    return root
  }

  /** the diverging bar: right of the axis is better, left is worse; no change and not measured are words only */
  private static bar(r: CompareRow): HTMLElement {
    const half = (side: 'worse' | 'better'): HTMLElement => Dom.el('span', { class: `tm-cmp-half ${side}` })
    const worse = half('worse')
    const better = half('better')
    if (r.verdict === 'better' || r.verdict === 'worse') {
      const bar = Dom.el('span', { class: `tm-cmp-bar ${r.verdict}`, style: `--size:${r.size.toFixed(3)}` })
      const text = Dom.el('span', { class: 'tm-cmp-change' }, r.text)
      if (r.verdict === 'better') { better.appendChild(bar); better.appendChild(text) } else { worse.appendChild(text); worse.appendChild(bar) }
    } else {
      better.appendChild(Dom.el('span', { class: 'tm-cmp-words', ...(r.verdict === 'same' ? { title: B.tallyHint.same } : {}) }, r.text))
    }
    return Dom.el('span', { class: 'tm-cmp-plot' }, worse, better)
  }

  /** the right pane and its two tabs; `bind` hands back how a picked row redraws it */
  private static aside(
    ctx: PageContext, st: RunsState, rows: CompareRow[],
    sides: { name: string; events: ProcessEvent[]; session: string | null; otherRun: boolean }[],
    enough: boolean,
    bind: (show: (row: CompareRow['id']) => void) => void,
  ): HTMLElement {
    const body = Dom.el('div', { role: 'tabpanel' })
    const [a, b] = sides.map((s): PaneSide => ({ name: s.name, tasks: PerTaskPane.tasks(s.events, ctx.data.config) }))
    const draw = (): void => {
      Dom.clear(body)
      if (st.tab === 'score') {
        const data = ScoreTokensPane.data(ctx.data.events, ctx.data.config, ctx.data.scoresByScope.session, ctx.data.sessionNames ?? {}, ctx.data.usualScore)
        body.appendChild(ScoreTokensPane.render(data, sides[0]!.session, sides[1]!.session, {
          otherRun: sides.some((s) => s.otherRun),
          filtered: ctx.events.length !== ctx.data.events.length,
        }))
        return
      }
      const row = rows.find((r) => r.id === st.row) ?? rows[0]!
      const format = row.id === 'time' ? Format.duration
        : row.id === 'output' ? (n: number) => Format.count(Math.round(n))
        : (n: number) => String(Math.round(n * 10) / 10)
      body.appendChild(PerTaskPane.render(row, a!, b!, format, enough))
    }
    const tabs = (['perTask', 'score'] as const).map((tab) => {
      const button = Dom.el('button', { type: 'button', role: 'tab', class: 'tm-cmp-tab', 'data-tab': tab, 'aria-selected': String(st.tab === tab) }, B.tabs[tab])
      button.addEventListener('click', () => {
        st.tab = tab
        for (const t of tabs) t.setAttribute('aria-selected', String(t === button))
        draw()
      })
      return button
    })
    bind((row) => { st.row = row; draw() })
    draw()
    return Dom.el('aside', { class: 'tm-cmp-aside' }, Dom.el('div', { class: 'tm-cmp-tabs', role: 'tablist', 'aria-label': B.tabsLabel }, ...tabs), body)
  }

  private static getState(key: object): RunsState {
    let st = CompareRunsPage.states.get(key)
    if (!st) {
      st = { a: null, b: null, by: 'session', row: 'output', tab: 'perTask' }
      CompareRunsPage.states.set(key, st)
    }
    return st
  }

  /**
   * The two latest sessions with enough tasks to call, else the two latest (session choices are in start order).
   * With a --compare run loaded, that run is B; other groupings start at their first two.
   */
  private static defaultPair(choices: Choice[], events: ProcessEvent[]): [string, string] {
    const other = choices.find((c, i) => i > 0 && c.fromOther)
    if (other) return [choices[0]!.id, other.id]
    const sessions = choices.filter((c) => c.id.startsWith('session:'))
    const tasks = new Map<string, Set<string>>()
    for (const e of events) {
      if (e.task_id !== '') tasks.set(e.session_id, (tasks.get(e.session_id) ?? new Set()).add(e.task_id))
    }
    const big = sessions.filter((c) => [...(c.sessions ?? [])].reduce((n, s) => n + (tasks.get(s)?.size ?? 0), 0) >= BeforeAfterModel.MIN_TASKS)
    const [a, b] = big.length >= 2 ? big.slice(-2) : sessions.length >= 2 ? sessions.slice(-2) : choices
    return [a!.id, b!.id]
  }

  private static combineEvents(ctx: PageContext): { combined: ProcessEvent[]; otherRunIds: Set<string> } {
    const primaryRunIds = new Set(ctx.events.map((e) => e.run_id))
    const otherRunIds = new Set<string>()
    const otherEvents = (ctx.data.other?.events ?? []).map((e) => {
      const collides = e.run_id !== '' && primaryRunIds.has(e.run_id)
      const nextRunId = collides ? `other:${e.run_id}` : e.run_id
      if (nextRunId !== '') otherRunIds.add(nextRunId)
      return collides ? { ...e, run_id: nextRunId } : e
    })
    return { combined: [...ctx.events, ...otherEvents], otherRunIds }
  }

  private static choicesFor(by: CompareBy, combined: ProcessEvent[], otherRunIds: Set<string>, ctx: PageContext): Choice[] {
    if (by === 'session') return CompareRunsPage.choices(combined, otherRunIds, ctx)
    return CompareRunsPage.grouped(by, combined, ctx)
  }

  /** Week, Branch or Model: sides are groups of sessions */
  private static grouped(by: CompareBy, combined: ProcessEvent[], ctx: PageContext): Choice[] {
    const present = new Set(combined.map((e) => e.session_id))
    const groups = new Map<string, Set<string>>()
    const add = (id: string, sid: string): void => {
      const set = groups.get(id) ?? new Set<string>()
      set.add(sid)
      groups.set(id, set)
    }
    if (by === 'week') {
      for (const [sid, ts] of CompareRunsPage.firstEvent(combined)) add(`week:${CompareRunsPage.isoWeek(ts)}`, sid)
    } else if (by === 'branch') {
      for (const [sid, branch] of Object.entries(ctx.data.sessionBranches ?? {})) {
        if (branch && present.has(sid)) add(`branch:${branch}`, sid)
      }
    } else {
      for (const [sid, model] of CompareRunsPage.modelOf(combined)) add(`model:${model}`, sid)
    }
    return [...groups]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, sessions]) => ({ id, label: id.slice(id.indexOf(':') + 1), sessions }))
  }

  private static firstEvent(combined: ProcessEvent[]): Map<string, number> {
    const first = new Map<string, number>()
    for (const e of combined) {
      const at = first.get(e.session_id)
      if (at === undefined || e.ts < at) first.set(e.session_id, e.ts)
    }
    return first
  }

  /** the model with the most output tokens in each session; empty when no event names a model */
  private static modelOf(combined: ProcessEvent[]): Map<string, string> {
    const tokens = new Map<string, Map<string, number>>()
    for (const e of combined) {
      const model = e.actor.model
      if (!model || model === '<synthetic>') continue
      const per = tokens.get(e.session_id) ?? new Map<string, number>()
      per.set(model, (per.get(model) ?? 0) + (e.tokens?.output ?? 0))
      tokens.set(e.session_id, per)
    }
    const best = new Map<string, string>()
    for (const [sid, per] of tokens) {
      let name = ''
      let most = -1
      for (const [model, n] of per) if (n > most) [name, most] = [model, n]
      best.set(sid, name)
    }
    return best
  }

  /** ISO week key, for example 2026-W50, from a timestamp in UTC */
  private static isoWeek(ts: number): string {
    const day = new Date(ts)
    const dayNr = (day.getUTCDay() + 6) % 7
    const thursday = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - dayNr + 3))
    const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4))
    firstThursday.setUTCDate(firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3)
    const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 86_400_000))
    return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
  }

  /** Compare by Session: saved groups, then each session by its name (or id), then the runs of a --compare case. Branches live under Branch. */
  private static choices(combined: ProcessEvent[], otherRunIds: Set<string>, ctx: PageContext): Choice[] {
    const otherEvents = combined.filter((e) => otherRunIds.has(e.run_id))
    const own = combined.filter((e) => !otherRunIds.has(e.run_id))
    const present = new Set(own.map((e) => e.session_id))

    const savedGroups: Choice[] = Object.entries(new SavedGroups(ctx.data.caseName ?? '').all()).flatMap(([name, ids]) => {
      const sessions = new Set(ids.filter((id) => present.has(id)))
      return sessions.size === 0 ? [] : [{ id: `group:${name}`, label: name, sessions, heading: 'Saved groups' }]
    })
    const names = SessionName.of(present, ctx.data.sessionNames)
    const otherRuns: Choice[] = CompareView.runs(otherEvents).map((r) => ({ id: r.id, label: r.label, fromOther: true }))
    const grouped = savedGroups.length > 0 || otherRuns.length > 0
    const sessionChoices: Choice[] = [...CompareRunsPage.firstEvent(own)]
      .sort(([a, x], [b, y]) => x - y || (a < b ? -1 : a > b ? 1 : 0))
      .map(([sid]) => ({ id: `session:${sid}`, label: names.get(sid)!, sessions: new Set([sid]), heading: grouped ? 'Sessions' : undefined }))
    const runs = otherRuns.map((r) => ({ ...r, heading: grouped ? 'Runs' : undefined }))

    if (present.size < 2 && runs.length === 0) return sessionChoices.slice(0, 1)
    return [...savedGroups, ...sessionChoices, ...runs]
  }

  /** the events of one side, with run_id set to the choice id */
  private static eventsFor(combined: ProcessEvent[], choice: Choice): ProcessEvent[] {
    const scoped = choice.sessions
      ? combined.filter((e) => choice.sessions!.has(e.session_id))
      : combined.filter((e) => e.run_id === choice.id)
    return scoped.map((e) => ({ ...e, run_id: choice.id }))
  }

  /** the task count of a side, or its session count when the events carry no task ids */
  private static units(events: ProcessEvent[]): { count: number; unit: string } {
    const tasks = new Set(events.filter((e) => e.task_id !== '').map((e) => TaskTags.key(e))).size
    if (tasks > 0) return { count: tasks, unit: W.unitTasks }
    return { count: new Set(events.map((e) => e.session_id)).size, unit: W.unitSessions }
  }

  private static picker(
    host: HTMLElement, ctx: PageContext, st: RunsState, choices: Choice[], idA: string, idB: string, events: ProcessEvent[][],
  ): CompareSide[] {
    const combined = CompareRunsPage.combineEvents(ctx).combined
    const optionLabel = (c: Choice): string => {
      const { count, unit } = CompareRunsPage.units(CompareRunsPage.eventsFor(combined, c))
      return `${c.label} (${count} ${count === 1 ? unit.replace(/s$/, '') : unit})`
    }
    return ([['a', idA, W.sideAName], ['b', idB, W.sideBName]] as const).map(([key, id, name], i) => {
      const select = CompareRunsPage.select(`run-${key}`, choices, id, optionLabel)
      select.setAttribute('aria-label', name)
      select.addEventListener('change', () => {
        st[key] = select.value
        CompareRunsPage.render(host, ctx)
      })
      const list = events[i]!
      const { count, unit } = CompareRunsPage.units(list)
      const first = list.reduce((m, e) => Math.min(m, e.ts), Infinity)
      const date = Format.dayTime(first).split(' ').slice(0, 2).join(' ')
      return { name, numbers: [], control: select, sub: B.sideLine(date, count, unit) }
    })
  }

  private static byRow(host: HTMLElement, ctx: PageContext, st: RunsState, options: CompareBy[]): HTMLElement {
    return Dom.el('p', { class: 'tm-runs-by-row' },
      Dom.el('span', { class: 'tm-muted' }, `${W.compareBy}: `),
      ...options.map((by) => {
        const on = by === st.by
        const btn = Dom.el('button', { type: 'button', class: on ? 'tm-runs-by tm-runs-by-on' : 'tm-runs-by', 'aria-pressed': String(on) }, W.by[by])
        btn.addEventListener('click', () => {
          st.by = by
          st.a = null
          st.b = null
          CompareRunsPage.render(host, ctx)
        })
        return btn
      }))
  }

  private static rowsTable(rows: MeasureRow[]): HTMLElement {
    const td = (text: string, cls = ''): HTMLElement => Dom.el('td', cls ? { class: cls } : {}, text)
    return Dom.el('details', { class: 'tm-details', style: 'margin-top:16px;' },
      Dom.el('summary', { class: 'tm-btn-link' }, W.table.summary),
      Dom.el('div', { style: 'overflow-x:auto;margin-top:10px;' },
        Dom.el('table', { class: 'tm-table' },
          Dom.el('thead', {}, Dom.el('tr', {}, ...[W.table.measure, W.table.a, W.table.rangeA, W.table.b, W.table.rangeB, W.table.change].map((h) => Dom.el('th', {}, h)))),
          Dom.el('tbody', {}, ...rows.map((r) => Dom.el('tr', {},
            td(r.label), td(r.aText, 'tm-mono'), td(r.aRange ?? '', 'tm-mono'), td(r.bText, 'tm-mono'), td(r.bRange ?? '', 'tm-mono'), td(r.verdictText, 'tm-mono')))))))
  }

  private static plainTable(rows: MeasureRow[], a: Measured, b: Measured): HTMLElement {
    const td = (text: string, id: string, side: Measured): HTMLElement =>
      Dom.el('td', { class: 'tm-mono', ...(id in side ? { title: B.over(side[id as keyof Measured]) } : {}) }, text)
    return Dom.el('div', { style: 'overflow-x:auto;margin-top:10px;' },
      Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...[W.table.measure, W.table.a, W.table.b].map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...rows.map((r) => Dom.el('tr', {}, Dom.el('td', {}, r.label), td(r.aText, r.id, a), td(r.bText, r.id, b))))))
  }

  private static select(control: string, choices: Choice[], value: string, optionLabel: (c: Choice) => string): HTMLSelectElement {
    const el = Dom.el('select', {
      'data-control': control,
      class: 'tm-cmp-select',
    }) as HTMLSelectElement
    const groups = new Map<string, HTMLElement>()
    for (const c of choices) {
      let parent: HTMLElement = el
      if (c.heading) {
        let grp = groups.get(c.heading)
        if (!grp) {
          grp = Dom.el('optgroup', { label: c.heading })
          groups.set(c.heading, grp)
          el.appendChild(grp)
        }
        parent = grp
      }
      parent.appendChild(Dom.el('option', { value: c.id }, optionLabel(c)))
    }
    el.value = value
    return el
  }

  private static percentChange(a: number, b: number): Change {
    const p = RunComparison.percent(a, b)
    if (p === null) return { text: COMPARE_WORDS.dash, tone: 'same' }
    if (Math.abs(p) <= NO_CHANGE_PCT) return { text: 'no change', tone: 'same' }
    return { text: `${p > 0 ? '+' : ''}${p}%`, tone: p < 0 ? 'good' : 'bad' }
  }

  private static stageRows(a: Side, b: Side, order: string[]): Array<{ stage: string; ca: StageCell | null; cb: StageCell | null }> {
    const names = [...new Set([...a.summary.stages, ...b.summary.stages].map((s) => s.stage))]
    const rank = (stage: string): number => {
      const k = order.indexOf(stage)
      return k < 0 ? order.length : k
    }
    names.sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : x > y ? 1 : 0))
    const cell = (s: Side, stage: string): StageCell | null => {
      const row = s.summary.stages.find((x) => x.stage === stage)
      return row === undefined ? null : { ms: row.ms, output: s.extras.stages.get(stage) ?? 0, loops: row.loops }
    }
    return names.map((stage) => ({ stage, ca: cell(a, stage), cb: cell(b, stage) }))
  }

  private static exactStageTable(a: Side, b: Side, order: string[]): HTMLElement {
    const rows = CompareRunsPage.stageRows(a, b, order)
    const maxMs = Math.max(0, ...rows.flatMap((r) => [r.ca?.ms ?? 0, r.cb?.ms ?? 0]))
    const td = (text: string, cls = ''): HTMLElement => Dom.el('td', cls ? { class: cls } : {}, text)
    const toneCls = (t: Change['tone']): string => (t === 'good' ? 'tm-mono tm-good' : t === 'bad' ? 'tm-mono tm-bad' : 'tm-mono tm-muted')

    const body = rows.map(({ stage, ca, cb }) => {
      const both = ca !== null && cb !== null
      const timeCh = both ? CompareRunsPage.percentChange(ca.ms, cb.ms) : { text: COMPARE_WORDS.dash, tone: 'same' as const }
      const out = (c: { output: number } | null): string => (c === null ? COMPARE_WORDS.dash : c.output === 0 ? COMPARE_WORDS.notMeasured : Format.count(c.output))
      const outCh = both && ca.output > 0 && cb.output > 0 ? CompareRunsPage.percentChange(ca.output, cb.output) : { text: COMPARE_WORDS.dash, tone: 'same' as const }
      const loopCls = both ? (cb.loops < ca.loops ? 'tm-mono tm-good' : cb.loops > ca.loops ? 'tm-mono tm-bad' : 'tm-mono') : 'tm-mono'

      const bars = Dom.el('div', { style: 'display:flex;flex-direction:column;gap:4px;min-width:120px;' })
      if (ca !== null) {
        const w = maxMs === 0 || ca.ms === 0 ? 0 : Math.max(2, Math.round((ca.ms / maxMs) * 100))
        bars.appendChild(Dom.el('span', { style: `display:block;height:7px;width:${w}%;background:${COLOR_A};border-radius:2px;` }))
      }
      if (cb !== null) {
        const w = maxMs === 0 || cb.ms === 0 ? 0 : Math.max(2, Math.round((cb.ms / maxMs) * 100))
        bars.appendChild(Dom.el('span', { style: `display:block;height:7px;width:${w}%;background:${COLOR_B};border-radius:2px;` }))
      }

      return Dom.el('tr', {},
        td(stage),
        td(ca ? Format.duration(ca.ms) : COMPARE_WORDS.dash, 'tm-mono'),
        td(cb ? Format.duration(cb.ms) : COMPARE_WORDS.dash, 'tm-mono'),
        td(timeCh.text, toneCls(timeCh.tone)),
        td(out(ca), 'tm-mono'),
        td(out(cb), 'tm-mono'),
        td(outCh.text, toneCls(outCh.tone)),
        td(ca ? String(ca.loops) : COMPARE_WORDS.dash, 'tm-mono'),
        td(cb ? String(cb.loops) : COMPARE_WORDS.dash, loopCls),
        Dom.el('td', {}, bars))
    })

    return Dom.el('div', { style: 'overflow-x:auto;margin-top:10px;' },
      Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...COMPARE_WORDS.runs.exactHeaders.map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...body)))
  }
}
