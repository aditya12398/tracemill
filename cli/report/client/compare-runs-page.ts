import { ActivityMapper } from '../../../hooks/process/activity-map'
import { RunComparison, type FlagInputBase, type RunExtras, type RunSummary } from '../../../hooks/process/analysis/comparison'
import type { ProcessEvent } from '../../../hooks/process/event'
import { StageInferrer } from '../../../hooks/process/stages/stage-inferrer'
import { CompareView } from '../../viewer/client/compare-view'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { SavedGroups } from '../../viewer/client/saved-groups'
import type { PageContext } from './page-registry'
import { COMPARE_WORDS, type CompareRunsMeasure } from './words/compare-words'

interface RunsState {
  a: string | null
  b: string | null
  measure: CompareRunsMeasure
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

/** Compare → Runs (Penpot board 20 & board 26 exact stage table). */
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

    const choices = CompareRunsPage.choices(combined, otherRunIds, ctx)
    if (choices.length < 2) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, COMPARE_WORDS.runs.singleSession(ctx.data.caseName)))
      return
    }

    const st = CompareRunsPage.getState(ctx.state)
    const defaultBIndex = (() => {
      const otherIdx = choices.findIndex((c, i) => i > 0 && c.fromOther)
      return otherIdx > 0 ? otherIdx : 1
    })()
    const idA = choices.some((c) => c.id === st.a) ? st.a! : choices[0]!.id
    const idB = choices.some((c) => c.id === st.b) ? st.b! : choices[defaultBIndex]!.id
    const choiceA = choices.find((c) => c.id === idA)!
    const choiceB = choices.find((c) => c.id === idB)!

    const input: FlagInputBase = { mapper: ActivityMapper.shared(ctx.data.config.mapping), config: ctx.data.config }
    const sideA = CompareRunsPage.summarizeChoice(combined, choiceA, input)
    const sideB = CompareRunsPage.summarizeChoice(combined, choiceB, input)
    const order = StageInferrer.order(ctx.data.config)

    const root = Dom.el('section', { class: 'tm-compare-runs' })
    host.appendChild(root)

    // Selectors row (Board 20)
    const selA = CompareRunsPage.select('run-a', choices, idA)
    selA.addEventListener('change', () => {
      st.a = selA.value
      CompareRunsPage.render(host, ctx)
    })
    const selB = CompareRunsPage.select('run-b', choices, idB)
    selB.addEventListener('change', () => {
      st.b = selB.value
      CompareRunsPage.render(host, ctx)
    })
    root.appendChild(Dom.el('div', {
      class: 'tm-compare-selectors',
      style: 'display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;margin-bottom:16px;',
    },
    Dom.el('span', { style: 'display:inline-flex;align-items:center;gap:8px;' },
      Dom.el('strong', {}, COMPARE_WORDS.runs.sideA),
      CompareRunsPage.swatch(COLOR_A),
      selA),
    Dom.el('span', { style: 'display:inline-flex;align-items:center;gap:8px;' },
      Dom.el('strong', {}, COMPARE_WORDS.runs.sideB),
      CompareRunsPage.swatch(COLOR_B),
      selB)))

    // Verdict headline + caption
    root.appendChild(Dom.el('h2', { class: 'tm-page-h', style: 'font-size:17px;' }, CompareRunsPage.verdict(sideA, sideB)))
    root.appendChild(Dom.el('p', { class: 'tm-page-sub' }, COMPARE_WORDS.runs.caption))

    // Four paired metric blocks
    root.appendChild(CompareRunsPage.pairedStats(sideA, sideB))
    root.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    // Where the difference is + Measure dropdown
    const measureEl = Dom.el('select', {
      'data-control': 'measure',
      style: 'font:inherit;font-size:13px;background:var(--page);color:var(--ink);border:1px solid var(--hairline);border-radius:6px;padding:3px 6px;',
    }) as HTMLSelectElement
    for (const [val, label] of COMPARE_WORDS.runs.measures) measureEl.appendChild(Dom.el('option', { value: val }, label))
    measureEl.value = st.measure
    measureEl.addEventListener('change', () => {
      st.measure = measureEl.value as CompareRunsMeasure
      CompareRunsPage.render(host, ctx)
    })

    root.appendChild(Dom.el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:10px;' },
      Dom.el('h3', { style: 'margin:0;font-size:15px;font-weight:600;' }, COMPARE_WORDS.runs.sectionHeading),
      Dom.el('span', { style: 'display:inline-flex;align-items:center;gap:8px;font-size:12px;' },
        Dom.el('span', { class: 'tm-muted' }, COMPARE_WORDS.runs.measureLabel),
        measureEl)))

    // Diverging stage bars
    root.appendChild(CompareRunsPage.divergingBars(sideA, sideB, st.measure, order))

    // Expandable exact figures stage table (Board 26)
    const details = Dom.el('details', { class: 'tm-details', style: 'margin-top:16px;' },
      Dom.el('summary', { class: 'tm-btn-link' }, COMPARE_WORDS.runs.exactSummary),
      CompareRunsPage.exactStageTable(sideA, sideB, order),
      Dom.el('p', { class: 'tm-muted', style: 'font-size:12px;margin:8px 0 0;' }, COMPARE_WORDS.runs.exactLegend))
    root.appendChild(details)
  }

  private static getState(key: object): RunsState {
    let st = CompareRunsPage.states.get(key)
    if (!st) {
      st = { a: null, b: null, measure: 'time' }
      CompareRunsPage.states.set(key, st)
    }
    return st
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

  private static choices(combined: ProcessEvent[], otherRunIds: Set<string>, ctx: PageContext): Choice[] {
    const present = new Set(combined.map((e) => e.session_id))
    const countSessions = (ids: Iterable<string>): number => new Set([...ids].filter((id) => present.has(id))).size
    const makeGroup = (kind: string, name: string, ids: string[]): Choice[] => {
      const sessions = new Set(ids.filter((id) => present.has(id)))
      if (sessions.size === 0) return []
      const heading = kind === 'group' ? 'Saved groups' : 'Branches'
      return [{ id: `${kind}:${name}`, label: `${name} (${COMPARE_WORDS.runs.sessionCount(sessions.size)})`, sessions, heading }]
    }

    const branches = new Map<string, string[]>()
    for (const [id, branch] of Object.entries(ctx.data.sessionBranches ?? {})) {
      if (!branch) continue
      branches.set(branch, [...(branches.get(branch) ?? []), id])
    }

    const savedGroups = Object.entries(new SavedGroups(ctx.data.caseName ?? '').all())
      .flatMap(([name, ids]) => makeGroup('group', name, ids))
    const branchChoices = [...branches]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .flatMap(([name, ids]) => makeGroup('branch', name, ids))

    const runSessions = new Map<string, Set<string>>()
    for (const e of combined) {
      if (e.run_id === '') continue
      const set = runSessions.get(e.run_id) ?? new Set<string>()
      set.add(e.session_id)
      runSessions.set(e.run_id, set)
    }

    const runChoices: Choice[] = CompareView.runs(combined).map((r) => ({
      id: r.id,
      label: `${r.label} (${COMPARE_WORDS.runs.sessionCount(countSessions(runSessions.get(r.id) ?? []))})`,
      heading: savedGroups.length > 0 || branchChoices.length > 0 ? 'Runs' : undefined,
      fromOther: otherRunIds.has(r.id),
    }))

    // Avoid duplicating a single session as both a branch and a run when no second session exists
    const allDistinctSessions = new Set(combined.map((e) => e.session_id))
    if (allDistinctSessions.size < 2 && otherRunIds.size === 0) return runChoices.slice(0, 1)

    const out = [...savedGroups, ...branchChoices, ...runChoices]
    if (out.length < 2 && allDistinctSessions.size >= 2) {
      const names = ctx.data.sessionNames ?? {}
      const sessionChoices: Choice[] = [...allDistinctSessions].sort().map((sid) => ({
        id: `session:${sid}`,
        label: `${names[sid] ?? sid} (1 session)`,
        sessions: new Set([sid]),
        heading: 'Sessions',
      }))
      return [...out, ...sessionChoices]
    }
    return out
  }

  private static select(control: string, choices: Choice[], value: string): HTMLSelectElement {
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
      parent.appendChild(Dom.el('option', { value: c.id }, c.label))
    }
    el.value = value
    return el
  }

  private static summarizeChoice(combined: ProcessEvent[], choice: Choice, input: FlagInputBase): Side {
    const events = choice.sessions
      ? combined.filter((e) => choice.sessions!.has(e.session_id)).map((e) => ({ ...e, run_id: choice.id }))
      : combined
    return {
      summary: RunComparison.summarize(events, choice.id, input),
      extras: RunComparison.extras(events, choice.id, input),
    }
  }

  private static verdict(a: Side, b: Side): string {
    const share = (from: number, to: number, less: string, more: string, same: string): string => {
      const p = RunComparison.percent(from, to)
      if (p === null) return ''
      return Math.abs(p) <= NO_CHANGE_PCT ? same : `${Math.abs(p)}% ${p < 0 ? less : more}`
    }
    const time = share(a.summary.total.ms, b.summary.total.ms, 'less active time than A', 'more active time than A', 'about the same active time as A')
    const output = share(a.extras.output, b.extras.output, 'fewer tokens', 'more tokens', 'about as many tokens')
    const loopDiff = b.summary.total.loops - a.summary.total.loops
    const times = Math.abs(loopDiff) === 1 ? 'once' : `${Math.abs(loopDiff)} times`
    const parts = [
      time && `took ${time}`,
      output && `wrote ${output}`,
      loopDiff !== 0 && `looped ${times} ${loopDiff < 0 ? 'less' : 'more'}`,
    ].filter((x): x is string => Boolean(x))
    if (parts.length === 0) return COMPARE_WORDS.runs.cannotCompare
    const last = parts.pop()!
    return `B ${parts.length > 0 ? `${parts.join(', ')} and ${last}` : last}.`
  }

  private static pairedStats(a: Side, b: Side): HTMLElement {
    const block = (
      label: string,
      va: number,
      vb: number,
      fmt: (n: number) => string,
      words: [less: string, more: string],
      change: Change,
    ): HTMLElement => {
      const max = Math.max(va, vb)
      const barRow = (side: 'A' | 'B', val: number, color: string): HTMLElement => {
        const pct = max === 0 ? 0 : Math.round((val / max) * 100)
        return Dom.el('div', { style: 'display:grid;grid-template-columns:14px 1fr auto;align-items:center;gap:8px;margin-top:4px;' },
          Dom.el('span', { class: 'tm-muted', style: 'font-size:11px;' }, side),
          Dom.el('span', { style: 'display:block;height:10px;' },
            Dom.el('span', { style: `display:block;height:10px;width:${pct}%;background:${color};border-radius:2px;` })),
          Dom.el('span', { class: 'tm-mono', style: 'font-size:12px;' }, fmt(val)))
      }
      const diffText = va === vb ? COMPARE_WORDS.runs.theSame : `B ${fmt(Math.abs(vb - va))} ${vb < va ? words[0] : words[1]}`
      const toneClass = change.tone === 'good' ? 'tm-good' : change.tone === 'bad' ? 'tm-bad' : 'tm-muted'
      return Dom.el('div', { class: 'tm-compare-stat' },
        Dom.el('div', { class: 'tm-muted', style: 'font-size:12px;font-weight:600;margin-bottom:4px;' }, label),
        barRow('A', va, COLOR_A),
        barRow('B', vb, COLOR_B),
        Dom.el('div', { class: toneClass, style: 'font-size:12px;font-weight:600;margin-top:6px;' }, diffText))
    }

    const less: [string, string] = ['less', 'more']
    const fewer: [string, string] = ['fewer', 'more']
    return Dom.el('div', {
      class: 'tm-compare-stats',
      style: 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin:16px 0;',
    },
    block(COMPARE_WORDS.runs.metrics.time, a.summary.total.ms, b.summary.total.ms, Format.duration, less, CompareRunsPage.percentChange(a.summary.total.ms, b.summary.total.ms)),
    block(COMPARE_WORDS.runs.metrics.output, a.extras.output, b.extras.output, Format.count, less, CompareRunsPage.percentChange(a.extras.output, b.extras.output)),
    block(COMPARE_WORDS.runs.metrics.loops, a.summary.total.loops, b.summary.total.loops, String, fewer, CompareRunsPage.countChange(a.summary.total.loops, b.summary.total.loops)),
    block(COMPARE_WORDS.runs.metrics.rework, a.extras.rework, b.extras.rework, String, fewer, CompareRunsPage.countChange(a.extras.rework, b.extras.rework)))
  }

  private static percentChange(a: number, b: number): Change {
    const p = RunComparison.percent(a, b)
    if (p === null) return { text: COMPARE_WORDS.dash, tone: 'same' }
    if (Math.abs(p) <= NO_CHANGE_PCT) return { text: 'no change', tone: 'same' }
    return { text: `${p > 0 ? '+' : ''}${p}%`, tone: p < 0 ? 'good' : 'bad' }
  }

  private static countChange(a: number, b: number): Change {
    const d = b - a
    if (d === 0) return { text: 'no change', tone: 'same' }
    return { text: `${d > 0 ? '+' : ''}${d}`, tone: d < 0 ? 'good' : 'bad' }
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

  private static cellValue(c: StageCell, measure: CompareRunsMeasure): number {
    return measure === 'time' ? c.ms : measure === 'output' ? c.output : c.loops
  }

  private static divergingBars(a: Side, b: Side, measure: CompareRunsMeasure, order: string[]): HTMLElement {
    const rows = CompareRunsPage.stageRows(a, b, order)
    const max = Math.max(0, ...rows.flatMap((r) => [r.ca, r.cb]).map((c) => (c ? CompareRunsPage.cellValue(c, measure) : 0)))
    const fmt = measure === 'time' ? Format.duration : measure === 'output' ? Format.count : String

    const sideCell = (side: 'a' | 'b', c: StageCell | null): HTMLElement => {
      const align = side === 'a' ? 'justify-content:flex-end;' : 'justify-content:flex-start;'
      if (c === null) {
        return Dom.el('div', { style: `display:flex;align-items:center;gap:8px;${align}` },
          Dom.el('span', { class: 'tm-muted', style: 'font-size:12px;' }, COMPARE_WORDS.runs.notDone))
      }
      const val = CompareRunsPage.cellValue(c, measure)
      const pct = max === 0 ? 0 : Math.round((val / max) * 80)
      const bar = Dom.el('span', {
        style: `display:inline-block;height:14px;width:${pct}%;background:${side === 'a' ? COLOR_A : COLOR_B};border-radius:2px;`,
      })
      const label = Dom.el('span', { class: 'tm-mono', style: 'font-size:12px;white-space:nowrap;' }, fmt(val))
      return Dom.el('div', { style: `display:flex;align-items:center;gap:8px;${align}` },
        ...(side === 'a' ? [label, bar] : [bar, label]))
    }

    const diffInfo = (ca: StageCell | null, cb: StageCell | null): Change => {
      if (ca === null && cb !== null) return { text: COMPARE_WORDS.runs.onlyInB, tone: 'same' }
      if (cb === null && ca !== null) return { text: COMPARE_WORDS.runs.onlyInA, tone: 'same' }
      if (ca === null || cb === null) return { text: COMPARE_WORDS.dash, tone: 'same' }
      const from = CompareRunsPage.cellValue(ca, measure)
      const to = CompareRunsPage.cellValue(cb, measure)
      if (from === to) return { text: COMPARE_WORDS.runs.theSame, tone: 'same' }
      const word = to < from ? (measure === 'loops' ? 'fewer' : 'less') : 'more'
      const p = RunComparison.percent(from, to)
      const pctText = p === null || measure === 'loops' ? '' : ` (${p > 0 ? '+' : ''}${p}%)`
      return { text: `${fmt(Math.abs(to - from))} ${word}${pctText}`, tone: to < from ? 'good' : 'bad' }
    }

    const gridStyle = 'display:grid;grid-template-columns:1fr minmax(90px,auto) 1fr minmax(150px,auto);align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--hairline);'
    const header = Dom.el('div', { style: `${gridStyle}font-size:11px;font-weight:600;color:var(--muted);` },
      Dom.el('span', { style: 'text-align:right;' }, COMPARE_WORDS.runs.mirrorHeaders[0]),
      Dom.el('span', { style: 'text-align:center;' }, COMPARE_WORDS.runs.mirrorHeaders[1]),
      Dom.el('span', {}, COMPARE_WORDS.runs.mirrorHeaders[2]),
      Dom.el('span', {}, COMPARE_WORDS.runs.mirrorHeaders[3]))

    const body = rows.map(({ stage, ca, cb }) => {
      const d = diffInfo(ca, cb)
      const toneClass = d.tone === 'good' ? 'tm-good' : d.tone === 'bad' ? 'tm-bad' : 'tm-muted'
      return Dom.el('div', { class: 'tm-mirror-row', style: gridStyle },
        sideCell('a', ca),
        Dom.el('span', { style: 'text-align:center;font-size:13px;font-weight:600;' }, stage),
        sideCell('b', cb),
        Dom.el('span', { class: toneClass, style: 'font-size:13px;font-weight:600;white-space:nowrap;' }, d.text))
    })

    return Dom.el('div', { class: 'tm-mirror' }, header, ...body)
  }

  private static exactStageTable(a: Side, b: Side, order: string[]): HTMLElement {
    const rows = CompareRunsPage.stageRows(a, b, order)
    const maxMs = Math.max(0, ...rows.flatMap((r) => [r.ca?.ms ?? 0, r.cb?.ms ?? 0]))
    const td = (text: string, cls = ''): HTMLElement => Dom.el('td', cls ? { class: cls } : {}, text)
    const toneCls = (t: Change['tone']): string => (t === 'good' ? 'tm-mono tm-good' : t === 'bad' ? 'tm-mono tm-bad' : 'tm-mono tm-muted')

    const body = rows.map(({ stage, ca, cb }) => {
      const both = ca !== null && cb !== null
      const timeCh = both ? CompareRunsPage.percentChange(ca.ms, cb.ms) : { text: COMPARE_WORDS.dash, tone: 'same' as const }
      const outCh = both ? CompareRunsPage.percentChange(ca.output, cb.output) : { text: COMPARE_WORDS.dash, tone: 'same' as const }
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
        td(ca ? Format.count(ca.output) : COMPARE_WORDS.dash, 'tm-mono'),
        td(cb ? Format.count(cb.output) : COMPARE_WORDS.dash, 'tm-mono'),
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

  private static swatch(color: string): HTMLElement {
    return Dom.el('span', { style: `display:inline-block;width:12px;height:12px;border-radius:2px;background:${color};` })
  }
}
