import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison, type FlagInputBase, type RunExtras, type RunSummary } from '../../../hooks/process/analysis/comparison'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { StageInferrer } from '../../../hooks/process/stages/stage-inferrer'
import { CompareView } from '../../viewer/client/compare-view'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { SavedGroups } from '../../viewer/client/saved-groups'
import { BeforeAfterModel, type MeasureRow, type SideFigures } from './before-after-model'
import { AnswerHeader } from './ui/answer-header'
import { DumbbellRow } from './ui/dumbbell-row'
import { EmptyState } from './ui/empty-state'
import { NextLink } from './ui/next-link'
import { ReportRouter } from './report-router'
import type { PageContext } from './page-registry'
import { COMPARE_WORDS } from './words/compare-words'
import { RUNS_V093_WORDS as W } from './words/runs-v093-words'

type CompareBy = 'session' | 'week' | 'branch' | 'model'

interface RunsState {
  a: string | null
  b: string | null
  by: CompareBy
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

/** Compare → Before and after (v0.9.3 board B1). Stage table kept from the old Runs page. */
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

    const idA = choices.some((c) => c.id === st.a) ? st.a! : choices[0]!.id
    const idB = choices.some((c) => c.id === st.b) ? st.b! : choices[CompareRunsPage.defaultBIndex(choices)]!.id
    const choiceA = choices.find((c) => c.id === idA)!
    const choiceB = choices.find((c) => c.id === idB)!
    const order = StageInferrer.order(ctx.data.config)

    if (idA === idB) {
      root.appendChild(AnswerHeader.render({ question, headline: W.pickDifferent, sub: W.sub }))
      root.appendChild(CompareRunsPage.picker(host, ctx, st, options, choices, combined, idA, idB))
      return
    }

    const input: FlagInputBase = { mapper: ActivityMapper.shared(ctx.data.config.mapping), config: ctx.data.config }
    const eventsA = CompareRunsPage.eventsFor(combined, choiceA)
    const eventsB = CompareRunsPage.eventsFor(combined, choiceB)
    const figA = BeforeAfterModel.figures(eventsA, ctx.data.config)
    const figB = BeforeAfterModel.figures(eventsB, ctx.data.config)
    const rows = BeforeAfterModel.withRanges(BeforeAfterModel.rows(figA, figB), BeforeAfterModel.ranges(eventsA, ctx.data.config), BeforeAfterModel.ranges(eventsB, ctx.data.config))
    const enough = BeforeAfterModel.enough(figA, figB)
    const sideA: Side = { summary: RunComparison.summarize(eventsA, choiceA.id, input), extras: RunComparison.extras(eventsA, choiceA.id, input) }
    const sideB: Side = { summary: RunComparison.summarize(eventsB, choiceB.id, input), extras: RunComparison.extras(eventsB, choiceB.id, input) }

    root.appendChild(AnswerHeader.render({
      question,
      // with no recorded change between the sides there is no before and after, so no verdict either: only the differences
      headline: !enough ? W.headline.notEnough : hasOther ? CompareRunsPage.headline(rows) : CompareRunsPage.plainHeadline(rows),
      sub: hasOther ? (enough ? W.sub : W.subEarly) : `${W.subPlain} ${W.plainNote}`,
    }))
    root.appendChild(CompareRunsPage.picker(host, ctx, st, options, choices, combined, idA, idB))

    if (enough) {
      root.appendChild(Dom.el('p', { class: 'tm-muted', style: 'font-size:12px;margin:8px 0 0;' }, COMPARE_WORDS.runs.ownScale))
      root.appendChild(Dom.el('div', { class: 'tm-runs-rows' }, ...rows.map((r) => DumbbellRow.render(hasOther ? r : { ...r, verdict: 'same', neutral: true }))))
      root.appendChild(CompareRunsPage.rowsTable(rows))
    } else {
      root.appendChild(EmptyState.render({ title: W.tooEarly.title, body: W.tooEarly.body(figA.tasks, figB.tasks), hint: W.tooEarly.hint }))
      root.appendChild(CompareRunsPage.plainTable(rows))
    }

    root.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    root.appendChild(Dom.el('h3', { class: 'tm-runs-h' }, W.stagesHeading))
    root.appendChild(Dom.el('details', { class: 'tm-details' },
      Dom.el('summary', { class: 'tm-btn-link' }, COMPARE_WORDS.runs.exactSummary),
      CompareRunsPage.exactStageTable(sideA, sideB, order),
      Dom.el('p', { class: 'tm-muted', style: 'font-size:12px;margin:8px 0 0;' }, COMPARE_WORDS.runs.exactLegend)))

    root.appendChild(Dom.el('p', { class: 'tm-runs-links' },
      Dom.el('a', { class: 'tm-runs-link', href: ReportRouter.link('compare', 'setups') }, `${W.setupsLink} ›`)))
    root.appendChild(NextLink.row(
      NextLink.render(W.nextCost.question, W.nextCost.label, ReportRouter.link('compare', 'cost')),
      NextLink.render((hasOther ? W.nextCauses : W.nextCausesPlain).question, W.nextCauses.label, ReportRouter.link('problems', 'causes'))))
  }

  private static getState(key: object): RunsState {
    let st = CompareRunsPage.states.get(key)
    if (!st) {
      st = { a: null, b: null, by: 'session' }
      CompareRunsPage.states.set(key, st)
    }
    return st
  }

  private static defaultBIndex(choices: Choice[]): number {
    const otherIdx = choices.findIndex((c, i) => i > 0 && c.fromOther)
    return otherIdx > 0 ? otherIdx : 1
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
    const names = ctx.data.sessionNames ?? {}
    const otherRuns: Choice[] = CompareView.runs(otherEvents).map((r) => ({ id: r.id, label: r.label, fromOther: true }))
    const grouped = savedGroups.length > 0 || otherRuns.length > 0
    const sessionChoices: Choice[] = [...CompareRunsPage.firstEvent(own)]
      .sort(([a, x], [b, y]) => x - y || (a < b ? -1 : a > b ? 1 : 0))
      .map(([sid]) => ({ id: `session:${sid}`, label: names[sid] || sid, sessions: new Set([sid]), heading: grouped ? 'Sessions' : undefined }))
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
    host: HTMLElement, ctx: PageContext, st: RunsState, options: CompareBy[], choices: Choice[], combined: ProcessEvent[], idA: string, idB: string,
  ): HTMLElement {
    const optionLabel = (c: Choice): string => {
      const { count, unit } = CompareRunsPage.units(CompareRunsPage.eventsFor(combined, c))
      return `${c.label} (${count} ${count === 1 ? unit.replace(/s$/, '') : unit})`
    }
    const selA = CompareRunsPage.select('run-a', choices, idA, optionLabel)
    selA.addEventListener('change', () => {
      st.a = selA.value
      CompareRunsPage.render(host, ctx)
    })
    const selB = CompareRunsPage.select('run-b', choices, idB, optionLabel)
    selB.addEventListener('change', () => {
      st.b = selB.value
      CompareRunsPage.render(host, ctx)
    })
    return Dom.el('div', { class: 'tm-runs-picker' },
      CompareRunsPage.byRow(host, ctx, st, options),
      Dom.el('div', { class: 'tm-runs-sides' },
        Dom.el('span', { class: 'tm-runs-side' },
          Dom.el('span', { class: 'tm-runs-dot-a', 'aria-hidden': 'true' }),
          Dom.el('strong', {}, W.sideAName),
          selA),
        Dom.el('span', { class: 'tm-runs-side' },
          Dom.el('span', { class: 'tm-runs-dot-b', 'aria-hidden': 'true' }),
          Dom.el('strong', {}, W.sideBName),
          selB)))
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

  /** no recorded change: name the biggest difference, with both values, and no verdict */
  private static plainHeadline(rows: MeasureRow[]): string {
    const top = BeforeAfterModel.biggest(rows)
    if (top === null) return W.headline.plainSame
    return W.headline.plainBiggest(`${top.label.charAt(0).toLowerCase()}${top.label.slice(1)}`, top.aText, top.bText)
  }

  private static headline(rows: MeasureRow[]): string {
    // same order as the chart's figures: a rise from zero has no relative size, so it sorts after any change with a base
    const magnitude = (r: MeasureRow): number => (r.a === 0 ? (r.b === 0 ? 0 : -1) : Math.abs((r.b - r.a) / r.a))
    const biggest = (x: MeasureRow, y: MeasureRow): number => magnitude(y) - magnitude(x)
    const lower = (r: MeasureRow): string => `${r.label.charAt(0).toLowerCase()}${r.label.slice(1)}`
    const phrase = (r: MeasureRow): string => (r.a === 0 && r.b !== 0 ? W.headline.fromNone(lower(r), r.bText) : `${lower(r)} ${r.verdictText}`)
    const better = rows.filter((r) => r.verdict === 'better').sort(biggest).slice(0, 2)
    const worse = rows.filter((r) => r.verdict === 'worse').sort(biggest)[0]
    if (better.length === 0 && !worse) return W.headline.noChange
    const lead = better.length > 0 ? W.headline.better(better.map(phrase)) : W.headline.noneBetter
    return worse ? `${lead} ${W.headline.worse(phrase(worse))}` : lead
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

  private static plainTable(rows: MeasureRow[]): HTMLElement {
    const td = (text: string): HTMLElement => Dom.el('td', { class: 'tm-mono' }, text)
    return Dom.el('div', { style: 'overflow-x:auto;margin-top:10px;' },
      Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {}, ...[W.table.measure, W.table.a, W.table.b].map((h) => Dom.el('th', {}, h)))),
        Dom.el('tbody', {}, ...rows.map((r) => Dom.el('tr', {}, Dom.el('td', {}, r.label), td(r.aText), td(r.bText))))))
  }

  private static select(control: string, choices: Choice[], value: string, optionLabel: (c: Choice) => string): HTMLSelectElement {
    const el = Dom.el('select', {
      'data-control': control,
      style: 'font:inherit;font-size:13px;background:var(--page);color:var(--ink);border:1px solid var(--hairline);border-radius:6px;padding:3px 6px;',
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
