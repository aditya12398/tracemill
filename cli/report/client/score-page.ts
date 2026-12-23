import { FactText } from './fact-text'
import { Format } from '../../viewer/client/format'
import { WeekKey } from '../../score/week-key'
import { GradeHold } from './grade-hold'
import { ScoreHold } from './score-hold'
import { FactsView } from './facts-view'
import { FactWords } from './words/fact-words'
import { Dom } from '../../viewer/client/dom'
import { AXIS_IDS, AXIS_LABELS, type AxisId } from '../../score/axis-id'
import type { ProcessEvent } from '../../../hooks/process/event'
import type { AxisScore, ScoreResult } from '../../score/score-result'
import type { TaskMode } from '../../score/task-mode'
import { AnswerHeader } from './ui/answer-header'
import { EmptyState } from './ui/empty-state'
import { MeterRow } from './ui/meter-row'
import { NextLink } from './ui/next-link'
import { HoverNote } from './hover-note'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { OverviewWords } from './words/overview-words'
import { ScoreUsual } from './score-usual'
import { SuccessEvidence } from './success-evidence'
import { SCORING_MODE_OPTIONS, SCORE_WORDS } from './words/score-words'
import { SCORE_V093_WORDS as W } from './words/score-v093-words'

type ScoreScope = 'project' | 'session' | 'week'

interface ScoreViewState {
  scope: ScoreScope
  selectedSessionId: string | null
  selectedWeekKey: string | null
  selectedAxis: AxisId | null
}

/** Score page (v0.9.3): "How is my agent doing?", the same question as Overview, about the same number */
export class ScorePage {
  private static readonly viewStates = new WeakMap<object, ScoreViewState>()
  private static readonly BANDS_FROM_TASKS = 10
  private static readonly TREND_W = 280
  private static readonly TREND_H = 120
  /** room under the plot for the week dates */
  private static readonly TREND_DATES = 16
  /** room under the dates for each week's task count */
  private static readonly TREND_COUNTS = 14
  private static readonly TREND_PAD = 16
  /** the least space between two named weeks, and between two values */
  private static readonly TREND_LABEL_ROOM = 70
  private static readonly TREND_VALUE_ROOM = 36
  /** room on the right for the 70 and 50 labels */
  private static readonly TREND_RIGHT = 26

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = ScorePage.stateFor(ctx)
    const score = ScorePage.activeScore(ctx, view)

    if (score === null || score.composite === null) {
      host.appendChild(Dom.el('p', { class: 'tm-answer-q' }, W.question))
      host.appendChild(ScorePage.buildEmpty(ctx, score))
    } else {
      const events = ScorePage.evidenceEvents(ctx, view)
      // one rule (ScoreHold): the lowest area that counts in the score; it is named as holding you back only under the good band or when it holds the grade
      const weakest = ScoreHold.weakest(score, events)?.axis ?? null
      const holding = ScoreHold.holding(score, events)?.axis ?? null
      const weakestLabel = holding ? AXIS_LABELS[holding] : null
      host.appendChild(AnswerHeader.render({
        question: W.question,
        headline: W.headline(score.composite, score.grade, ctx.data.usualScore, weakestLabel),
        // the project score's task count is a report fact; another scope or mode counts its own tasks
        sub: score === ctx.data.score
          ? FactText.nodes(FactWords.scoreBasedOn(score.earlyEstimate, FactsView.of(ctx)), FactsView.of(ctx))
          : W.subLine(score.counts.inScope, score.earlyEstimate),
      }))
      const selectedAxis: AxisId = view.selectedAxis
        ?? weakest
        ?? score.axes.find((a) => a.score !== null)?.axis
        ?? 'focus'
      const layout = Dom.el('div', { class: 'tm-score-layout' })
      layout.appendChild(ScorePage.buildLeft(ctx, view, score))
      layout.appendChild(ScorePage.buildCentre(ctx, view, score, selectedAxis))
      layout.appendChild(ScorePage.buildDetail(ctx, view, score, selectedAxis))
      host.appendChild(layout)
    }

    host.appendChild(NextLink.row(
      NextLink.render(W.causesLink, 'Causes', ReportRouter.link('problems', 'causes')),
      NextLink.render('Did a change help?', 'Before and after', ReportRouter.link('compare', 'runs')),
    ))
  }

  /** the events that can show a commit or test result for the score on screen */
  private static evidenceEvents(ctx: PageContext, view: ScoreViewState): ProcessEvent[] {
    if (view.scope !== 'session') return ctx.events
    const id = ScorePage.pickedSession(ctx, view)
    return ctx.events.filter((e) => e.session_id === id)
  }

  private static stateFor(ctx: PageContext): ScoreViewState {
    let s = ScorePage.viewStates.get(ctx.state)
    if (!s) {
      const qScope = ctx.route.query?.scope
      const initScope: ScoreScope = (qScope === 'session' || qScope === 'week') ? qScope : 'project'
      s = {
        scope: initScope,
        selectedSessionId: null,
        selectedWeekKey: null,
        selectedAxis: null,
      }
      ScorePage.viewStates.set(ctx.state, s)
    }
    return s
  }

  private static activeScore(ctx: PageContext, view: ScoreViewState): ScoreResult | null {
    if (view.scope === 'session') {
      const id = ScorePage.pickedSession(ctx, view)
      return id ? (ctx.data.scoresByScope.session[id] ?? null) : null
    }
    if (view.scope === 'week') {
      const key = ScorePage.pickedWeek(ctx, view)
      return key ? (ctx.data.scoresByScope.week[key] ?? null) : null
    }
    if (ctx.state.scoringMode !== 'auto') {
      return ctx.data.scoresByMode[ctx.state.scoringMode] ?? null
    }
    return ctx.data.score
  }

  /** Newest session first, by computedAt. */
  private static sessionOrder(ctx: PageContext): string[] {
    const sessions = ctx.data.scoresByScope.session
    return Object.keys(sessions).sort((a, b) => (sessions[b]?.computedAt ?? 0) - (sessions[a]?.computedAt ?? 0))
  }

  /** Newest week first. Week keys such as 2026-W51 sort by date as text. */
  private static weekOrder(ctx: PageContext): string[] {
    return Object.keys(ctx.data.scoresByScope.week).sort().reverse()
  }

  private static pickedSession(ctx: PageContext, view: ScoreViewState): string | null {
    const sessions = ctx.data.scoresByScope.session
    if (view.selectedSessionId && view.selectedSessionId in sessions) return view.selectedSessionId
    return ScorePage.sessionOrder(ctx)[0] ?? null
  }

  private static pickedWeek(ctx: PageContext, view: ScoreViewState): string | null {
    const weeks = ctx.data.scoresByScope.week
    if (view.selectedWeekKey && view.selectedWeekKey in weeks) return view.selectedWeekKey
    return ScorePage.weekOrder(ctx)[0] ?? null
  }

  private static buildPicker(ctx: PageContext, view: ScoreViewState): HTMLElement | null {
    if (view.scope === 'session') {
      const order = ScorePage.sessionOrder(ctx)
      if (order.length === 0) return null
      const current = ScorePage.pickedSession(ctx, view)
      const picker = Dom.el('select', { class: 'tm-score-mode-select', 'aria-label': 'Session', 'data-control': 'session-pick' })
      for (const id of order) {
        const attrs: Record<string, string> = { value: id }
        if (id === current) attrs.selected = 'selected'
        picker.appendChild(Dom.el('option', attrs, ctx.data.sessionNames?.[id] ?? id))
      }
      picker.addEventListener('change', () => {
        view.selectedSessionId = (picker as HTMLSelectElement).value
        ctx.rerender()
      })
      return Dom.el('div', { class: 'tm-score-mode-wrap' }, picker)
    }
    if (view.scope === 'week') {
      const order = ScorePage.weekOrder(ctx)
      if (order.length === 0) return null
      const current = ScorePage.pickedWeek(ctx, view)
      const picker = Dom.el('select', { class: 'tm-score-mode-select', 'aria-label': 'Week', 'data-control': 'week-pick' })
      for (const key of order) {
        const attrs: Record<string, string> = { value: key }
        if (key === current) attrs.selected = 'selected'
        picker.appendChild(Dom.el('option', attrs, key))
      }
      picker.addEventListener('change', () => {
        view.selectedWeekKey = (picker as HTMLSelectElement).value
        ctx.rerender()
      })
      return Dom.el('div', { class: 'tm-score-mode-wrap' }, picker)
    }
    return null
  }

  private static buildEmpty(ctx: PageContext, score: ScoreResult | null): HTMLElement {
    if (ctx.data.health?.dbUnreadable) return EmptyState.render({ title: OverviewWords.NOT_READ, body: OverviewWords.PROBLEMS_NOT_READ })
    const finished = score ? score.counts.finishedTotal : (ctx.data.scopeTasks ?? null)
    const needed = score ? score.counts.neededTotal : null
    return EmptyState.render({
      title: W.emptyTitle,
      body: W.emptyBody(needed, finished),
    })
  }

  private static buildLeft(ctx: PageContext, view: ScoreViewState, score: ScoreResult): HTMLElement {
    const col = Dom.el('section', { class: 'tm-score-summary' })
    // render() returns the empty state when composite is null, so it is a number here
    const val = Math.round(score.composite as number)
    const hero = Dom.el('div', { class: 'tm-score-hero' },
      Dom.el('span', { class: 'tm-score-big' }, String(val)))
    if (score.grade !== null) hero.appendChild(Dom.el('span', { class: 'tm-score-grade' }, score.grade))
    col.appendChild(hero)
    const heldBy = GradeHold.by(score.composite as number, score.grade, score.axes)
    if (heldBy !== null) col.appendChild(Dom.el('p', { class: 'tm-score-meta' }, W.gradeHeldBack(heldBy)))
    col.appendChild(Dom.el('p', { class: 'tm-score-meta' }, `out of 100 · ${ctx.data.periodLabel}`))
    col.appendChild(ScorePage.buildGradeScale(val, ctx.data.usualScore))

    if (score.earlyEstimate) {
      col.appendChild(Dom.el('div', { class: 'tm-score-flag' },
        Dom.el('span', { class: 'tm-dot warn' }),
        HoverNote.trigger(
          SCORE_WORDS.earlyEstimateTitle,
          SCORE_WORDS.earlyEstimateBody(score.counts.finishedTotal, score.counts.neededTotal),
          SCORE_WORDS.earlyEstimateTitle,
        )))
    }
    if (score.smallSample) {
      col.appendChild(Dom.el('p', { class: 'tm-score-muted' }, W.smallSample))
    }

    const judgeOff = score.judgeId === ''
    if (judgeOff) {
      col.appendChild(Dom.el('p', { class: 'tm-score-tier' },
        Dom.el('span', { class: 'tm-score-note' }, SCORE_WORDS.judgeOffNote, ' '),
        Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link' }, `${SCORE_WORDS.judgeOffLink} ›`)))
    } else {
      col.appendChild(Dom.el('p', { class: 'tm-score-tier' },
        Dom.el('span', { class: 'tm-score-note' }, `AI-judged${ctx.data.demo ? ' with sample answers' : ''} · ${SCORE_WORDS.judgeTestLine(ctx.data.judge)}`)))
    }

    const scopeBar = Dom.el('div', { class: 'tm-score-scope-tabs', role: 'tablist', 'aria-label': 'Score scope' })
    for (const s of [
      { id: 'project' as const, label: 'Project' },
      { id: 'session' as const, label: 'Session' },
      { id: 'week' as const, label: 'Week' },
    ]) {
      const active = view.scope === s.id
      const btn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(active),
        'data-scope': s.id,
        class: active ? 'tm-pop-tab active' : 'tm-pop-tab',
      }, s.label)
      btn.addEventListener('click', () => {
        view.scope = s.id
        ctx.rerender()
      })
      scopeBar.appendChild(btn)
    }
    col.appendChild(scopeBar)

    const picker = ScorePage.buildPicker(ctx, view)
    if (picker) col.appendChild(picker)

    const modeSelect = Dom.el('select', {
      class: 'tm-score-mode-select',
      'aria-label': 'Scoring mode',
      'data-control': 'scoring-mode',
    })
    for (const opt of SCORING_MODE_OPTIONS) {
      const attrs: Record<string, string> = { value: opt.id }
      if (ctx.state.scoringMode === opt.id) attrs.selected = 'selected'
      modeSelect.appendChild(Dom.el('option', attrs, opt.label))
    }
    modeSelect.addEventListener('change', (ev: Event) => {
      const raw = (ev.target as HTMLSelectElement | null)?.value ?? (modeSelect as HTMLSelectElement).value
      const next = (raw === 'auto' || raw === 'build' || raw === 'fix' || raw === 'research' || raw === 'ops')
        ? (raw as TaskMode | 'auto')
        : 'auto'
      view.scope = 'project'
      ctx.state.set({ scoringMode: next })
      ctx.rerender()
    })
    col.appendChild(Dom.el('div', { class: 'tm-score-mode-wrap' }, modeSelect))

    col.appendChild(Dom.el('p', { class: 'tm-score-method-link' },
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, `${W.methodLink} ›`)))
    return col
  }

  private static buildGradeScale(value: number, usual: number | null): HTMLElement {
    const pct = Math.max(0, Math.min(100, value))
    const dotTone = value >= 70 ? 'good' : value >= 55 ? 'warn' : 'bad'
    const track = Dom.el('div', {
      class: 'tm-grade-track',
      role: 'img',
      'aria-label': `Score ${value} out of 100 on grade scale: E under 40, D 40 to 54, C 55 to 69, B 70 to 84, A 85 plus`,
    },
    Dom.el('span', { class: 'tm-grade-seg e', style: 'width:40%' }),
    Dom.el('span', { class: 'tm-grade-seg d', style: 'width:15%' }),
    Dom.el('span', { class: 'tm-grade-seg c', style: 'width:15%' }),
    Dom.el('span', { class: 'tm-grade-seg b', style: 'width:15%' }),
    Dom.el('span', { class: 'tm-grade-seg a', style: 'width:15%' }),
    ...(usual !== null ? [Dom.el('span', {
      class: 'tm-grade-usual',
      style: `left:${Math.max(0, Math.min(100, Math.round(usual)))}%`,
      title: `Your usual: ${Math.round(usual)}`,
    })] : []),
    Dom.el('span', {
      class: `tm-grade-marker ${dotTone}`,
      style: `left:${pct}%`,
      title: `This score: ${value}`,
    }))

    const ticks = Dom.el('div', { class: 'tm-grade-ticks', 'aria-hidden': 'true' },
      // each label at the start of its band, to the same scale as the track
      ...([['E', 0], ['D 40', 40], ['C 55', 55], ['B 70', 70], ['A 85+', 85]] as const).map(([label, start]) =>
        Dom.el('span', { style: `left:${start}%` }, label)))

    return Dom.el('div', { class: 'tm-grade-scale' }, track, ticks)
  }

  private static buildCentre(ctx: PageContext, view: ScoreViewState, score: ScoreResult, selectedAxis: AxisId): HTMLElement {
    const col = Dom.el('section', { class: 'tm-score-centre' })
    const bands = !score.smallSample && score.counts.finishedTotal >= ScorePage.BANDS_FROM_TASKS
    const evidence = ScorePage.evidenceEvents(ctx, view)
    for (const axis of AXIS_IDS) {
      const ax = score.axes.find((a) => a.axis === axis)
      const unmeasured = SuccessEvidence.isMissing(ax, evidence)
      const value = unmeasured ? null : ax?.score ?? null
      const usual = unmeasured ? null : ScoreUsual.forAxis(ctx.data.scoresByScope.session, axis)
      const change = ScorePage.deltaFor(value, usual, ScorePage.weeksOf(ctx, axis))
      // an area with no weight is shown but does not count in the score, so it never holds the score back (ScoreHold)
      const uncounted = value !== null && (ax?.weight ?? 0) <= 0
      const delta = uncounted ? { text: change ? `${change.text} · ${W.notCounted}` : W.notCounted, tone: change?.tone ?? '' as const } : change
      col.appendChild(MeterRow.render({
        label: AXIS_LABELS[axis],
        key: axis,
        value,
        missing: unmeasured ? `${W.notMeasured}: ${SuccessEvidence.reason(ax, evidence, W.successNoEvidence)}` : ScorePage.missingText(axis, ax),
        usual,
        bands,
        selected: axis === selectedAxis,
        delta: delta?.text,
        deltaTone: delta?.tone,
        onSelect: () => {
          view.selectedAxis = axis
          ctx.rerender()
        },
      }))
    }

    const legend = Dom.el('div', { class: 'tm-score-legend' })
    if (bands) {
      legend.appendChild(ScorePage.swatch('poor', W.legendPoor))
      legend.appendChild(ScorePage.swatch('mid', W.legendMid))
      legend.appendChild(ScorePage.swatch('good', W.legendGood))
    }
    legend.appendChild(Dom.el('span', { class: 'tm-score-legend-usual' }, W.legendUsual))
    if (ctx.data.usualScore !== null && ctx.data.usualScore !== undefined) legend.appendChild(Dom.el('span', { class: 'tm-muted' }, ` ${W.usualMeans}`))
    col.appendChild(legend)
    return col
  }

  private static swatch(band: 'poor' | 'mid' | 'good', label: string): HTMLElement {
    return Dom.el('span', { class: 'tm-score-legend-item' },
      Dom.el('span', { class: `tm-score-swatch ${band}`, 'aria-hidden': 'true' }),
      label)
  }

  /** weeks: the area's weekly scores, oldest first; level with usual is not said while they fall */
  private static deltaFor(value: number | null, usual: number | null, weeks: number[] = []): { text: string; tone: 'good' | 'bad' | '' } | null {
    if (value === null || usual === null) return null
    const d = Math.round(value) - Math.round(usual)
    if (d > 0) return { text: `+${d} vs usual`, tone: 'good' }
    if (d < 0) return { text: `${d} vs usual`, tone: 'bad' }
    const recent = weeks.slice(-W.trendMinWeeks).map((v) => Math.round(v))
    const falling = recent.length >= W.trendMinWeeks && recent.every((v, i) => i === 0 || v < recent[i - 1]!)
    return falling ? { text: W.fallingWeeks(recent[0]!, recent[recent.length - 1]!, recent.length), tone: 'bad' } : { text: W.levelWithUsual, tone: '' }
  }

  /** the area's weekly scores, oldest first */
  private static weeksOf(ctx: PageContext, axis: AxisId): number[] {
    return Object.keys(ctx.data.scoresByScope.week).sort()
      .map((key) => ctx.data.scoresByScope.week[key]?.axes.find((a) => a.axis === axis)?.score ?? null)
      .filter((v): v is number => v !== null)
  }

  private static missingText(axis: AxisId, ax: AxisScore | undefined): string {
    if (ax?.dropped === 'no-data') {
      const reason = axis === 'success' ? W.successNoData : W.noDataYet
      return `${W.notMeasured}: ${reason}`
    }
    if (ax?.dropped === 'not-in-mode') return `${W.notMeasured}: ${W.notUsedInMode}`
    return W.notMeasured
  }

  private static buildDetail(ctx: PageContext, view: ScoreViewState, score: ScoreResult, selectedAxis: AxisId): HTMLElement {
    const col = Dom.el('aside', { class: 'tm-score-detail' })
    const ax: AxisScore | undefined = score.axes.find((a) => a.axis === selectedAxis)
    const label = AXIS_LABELS[selectedAxis]
    const missingReason = SuccessEvidence.reason(ax, ScorePage.evidenceEvents(ctx, view), W.successNoEvidence)
    const unmeasured = missingReason !== null
    const valNum = !unmeasured && ax?.score !== null && ax?.score !== undefined ? Math.round(ax.score) : null
    const valStr = valNum !== null ? `${valNum} of 100` : 'not measured'
    const dotCls = valNum === null ? 'tm-dot' : valNum >= 70 ? 'tm-dot good' : valNum >= 55 ? 'tm-dot warn' : 'tm-dot bad'
    const roughJudge = SCORE_WORDS.isJudgeRough(ctx.data.judge)

    col.appendChild(Dom.el('h2', { class: 'tm-score-detail-h' },
      Dom.el('span', { class: dotCls, 'aria-hidden': 'true' }),
      `${label} ${valStr}`))

    if (ax?.dropped === 'not-in-mode') {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, `${label} ${W.notUsedInMode}.`))
    } else if (unmeasured) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, missingReason))
    } else if (valNum === null) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, W.notEnoughData))
    }
    col.appendChild(Dom.el('p', { class: 'tm-score-axis-desc' }, SCORE_WORDS.axisSummary(selectedAxis)))
    // the figure the score is read from, so the 0 to 100 number can be checked against something countable
    if (selectedAxis === 'autonomy' && !unmeasured && typeof ax?.raw === 'number') {
      col.appendChild(Dom.el('p', { class: 'tm-score-axis-raw tm-muted' }, W.autonomyRaw(ax.raw, ax.n)))
    }

    const pulls = unmeasured ? [] : score.notes.filter((n) => n.toLowerCase().includes(label.toLowerCase()))
    let correctionsLink = false
    if (selectedAxis === 'reliability' && !unmeasured && score.scope.kind === 'project') {
      const count = (id: string): number => ctx.data.failureModes.find((m) => m.id === id)?.count ?? 0
      const line = W.reliabilityPulls(count('tool_error'), count('loop'))
      if (line !== null) pulls.push(line)
    }
    if (selectedAxis === 'autonomy' && !unmeasured) {
      const evs = ScorePage.evidenceEvents(ctx, view)
      const corrections = evs.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction').length
      const permissions = evs.filter((e) => (e.permission?.answer ?? '') !== '').length
      const questions = evs.filter((e) => e.event_type === 'decision').length
      const denials = evs.filter((e) => e.friction_kind === 'permission_denial').length
      const line = W.autonomyPulls(corrections, permissions, questions, denials)
      if (line !== null) pulls.push(line)
      // show what was corrected, from the recorded prompt text, and where every correction is listed
      const said = evs.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction' && e.intent !== '').map((e) => e.intent)
      if (said.length > 0) pulls.push(W.correctionQuote(said[said.length - 1]!, said.length))
      if (corrections > 0) correctionsLink = true
    }
    if (selectedAxis === 'focus' && !unmeasured && score.scope.kind === 'project') {
      const count = (id: string): number => ctx.data.failureModes.find((m) => m.id === id)?.count ?? 0
      const line = W.focusPulls(count('loop'), count('rework'))
      if (line !== null) pulls.push(line)
    }
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.pullsDownHeading))
    if (pulls.length > 0) {
      for (const note of pulls) col.appendChild(Dom.el('p', { class: 'tm-score-note' }, note))
    } else {
      col.appendChild(Dom.el('p', { class: 'tm-score-note' }, W.nothingPullsDown(label)))
    }
    // autonomy is about you stepping in: its causes are your corrections, listed on Tasks, not on Causes
    col.appendChild(Dom.el('p', { class: 'tm-score-why-link' }, correctionsLink
      ? Dom.el('a', { href: ReportRouter.link('work', 'tasks', undefined, { filter: 'correction' }), class: 'tm-btn-link' }, `${W.correctionsLink} ›`)
      : Dom.el('a', { href: ReportRouter.link('problems', 'causes'), class: 'tm-btn-link' }, `${W.causesLink} ›`)))

    col.appendChild(ScorePage.buildTrend(ctx, selectedAxis, label))

    if (ax && valNum !== null) {
      const trustWord = SCORE_WORDS.trustWord(ax.trust, ax.judgeId, roughJudge)
      col.appendChild(Dom.el('p', { class: 'tm-score-source' },
        Dom.el('strong', {}, W.sourceHeading(label, valNum)),
        ' ',
        W.sourceLine(ax.n, trustWord)))
    }
    return col
  }

  /** a value label's baseline: above the point, else below, keeping its middle (baseline − 4) at least 6 from each reference line */
  private static valueLabelY(y: number, refs: number[]): number {
    const clear = (ty: number): number => Math.min(...refs.map((r) => Math.abs(ty - 4 - r)))
    const options = [y - 8, y + 14, y - 14, y + 20].filter((ty) => ty - 10 >= 0)
    return options.find((ty) => clear(ty) >= 6) ?? options.sort((a, b) => clear(b) - clear(a))[0] ?? y + 14
  }

  /** a week id "2026-12-07" as "7 Dec", the date format every report page uses; another id as it is */
  private static weekLabel(key: string): string {
    const start = WeekKey.start(key)
    return start === null ? key : Format.dayTime(start).replace(/ \d\d:\d\d$/, '')
  }

  private static taskCount(n: number): string {
    return `${n} ${n === 1 ? 'task' : 'tasks'}`
  }

  private static buildTrend(ctx: PageContext, axis: AxisId, label: string): HTMLElement {
    const wrap = Dom.el('div', { class: 'tm-score-trend' })
    wrap.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, `${W.trendHeading}: ${label}`))
    const weeks = Object.keys(ctx.data.scoresByScope.week).sort()
      .map((key) => {
        const a = ctx.data.scoresByScope.week[key]?.axes.find((x) => x.axis === axis)
        // n: the tasks this week's value comes from, so a week of 1 task is not read like a week of 20
        return { key, value: a?.score ?? null, n: a?.n ?? 0 }
      })
      .filter((w): w is { key: string; value: number; n: number } => w.value !== null)

    if (weeks.length < W.trendMinWeeks) {
      wrap.appendChild(Dom.el('p', { class: 'tm-score-note' }, W.trendNote(weeks.length)))
      return wrap
    }

    const { TREND_W: width, TREND_H: height, TREND_PAD: pad } = ScorePage
    const right = ScorePage.TREND_RIGHT
    const xAt = (i: number): number => pad + (i / (weeks.length - 1)) * (width - 2 * pad - right)
    const yAt = (v: number): number => pad + ((100 - v) / 100) * (height - 2 * pad)
    const svgAttrs = { viewBox: `0 0 ${width} ${height + ScorePage.TREND_DATES + ScorePage.TREND_COUNTS}`, class: 'tm-score-trend-svg', role: 'img', 'aria-label': `${label} by week` }
    const refYs = [yAt(70), yAt(50)]
    // when weeks sit closer than their labels are wide, only every second (third, …) one is named, counted back from the newest; the table has them all
    const gap = xAt(1) - xAt(0)
    const named = (i: number, room: number): boolean => (weeks.length - 1 - i) % Math.ceil(room / gap) === 0
    const svg = Dom.svg('svg', svgAttrs,
      Dom.svg('line', { x1: String(pad), x2: String(width - pad - right), y1: String(yAt(70)), y2: String(yAt(70)), class: 'tm-score-ref' }),
      Dom.svg('line', { x1: String(pad), x2: String(width - pad - right), y1: String(yAt(50)), y2: String(yAt(50)), class: 'tm-score-ref' }),
      Dom.svg('text', { x: String(width - pad - right + 6), y: String(yAt(70) + 3), class: 'tm-score-ref-label' }, document.createTextNode('70')),
      Dom.svg('text', { x: String(width - pad - right + 6), y: String(yAt(50) + 3), class: 'tm-score-ref-label' }, document.createTextNode('50')),
      Dom.svg('polyline', {
        points: weeks.map((w, i) => `${xAt(i)},${yAt(w.value)}`).join(' '),
        class: 'tm-score-trend-line',
        fill: 'none',
      }),
      // each week's value at its point, above or below, wherever it stays clear of the top edge and the 50 and 70 lines;
      // its week's date sits under the point, at the same x
      ...weeks.flatMap((w, i) => {
        const y = yAt(w.value)
        const ty = ScorePage.valueLabelY(y, refYs)
        const anchor = i === 0 ? 'start' : i === weeks.length - 1 ? 'end' : 'middle'
        return [
          Dom.svg('circle', { cx: String(xAt(i)), cy: String(y), r: '3', class: 'tm-score-trend-dot' }),
          ...(named(i, ScorePage.TREND_VALUE_ROOM) ? [Dom.svg('text', { x: String(xAt(i)), y: String(ty), 'text-anchor': anchor, class: 'tm-score-trend-val' }, document.createTextNode(String(Math.round(w.value))))] : []),
          ...(named(i, ScorePage.TREND_LABEL_ROOM) ? [Dom.svg('text', { x: String(xAt(i)), y: String(height + ScorePage.TREND_DATES - 4), 'text-anchor': anchor, class: 'tm-score-trend-date' }, document.createTextNode(ScorePage.weekLabel(w.key))),
          Dom.svg('text', { x: String(xAt(i)), y: String(height + ScorePage.TREND_DATES + ScorePage.TREND_COUNTS - 4), 'text-anchor': anchor, class: 'tm-score-trend-n' }, document.createTextNode(ScorePage.taskCount(w.n)))] : []),
        ]
      }))
    wrap.appendChild(svg)

    const tableDetails = Dom.el('details', { class: 'tm-details tm-score-trend-details' },
      Dom.el('summary', {}, 'Show as a table'))
    const tbody = Dom.el('tbody')
    for (const w of weeks) {
      tbody.appendChild(Dom.el('tr', {},
        Dom.el('td', { class: 'tm-mono' }, ScorePage.weekLabel(w.key)),
        Dom.el('td', { class: 'tm-mono' }, String(Math.round(w.value))),
        Dom.el('td', { class: 'tm-mono' }, String(w.n))))
    }
    tableDetails.appendChild(Dom.el('table', { class: 'tm-table' },
      Dom.el('thead', {}, Dom.el('tr', {}, Dom.el('th', {}, 'Week'), Dom.el('th', {}, label), Dom.el('th', {}, 'Tasks'))),
      tbody))
    wrap.appendChild(tableDetails)
    return wrap
  }
}
