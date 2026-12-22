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

/** Score page (v0.9.3): "How am I doing?" */
export class ScorePage {
  private static readonly viewStates = new WeakMap<object, ScoreViewState>()
  private static readonly BANDS_FROM_TASKS = 10
  private static readonly TREND_W = 280
  private static readonly TREND_H = 120
  private static readonly TREND_PAD = 16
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
      const weakest = SuccessEvidence.weakest(score, events)?.axis ?? null
      const weakestLabel = weakest ? AXIS_LABELS[weakest] : null
      host.appendChild(AnswerHeader.render({
        question: W.question,
        headline: W.headline(score.composite, score.grade, ctx.data.usualScore, weakestLabel),
        sub: W.subLine(score.counts.inScope, score.earlyEstimate),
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
        Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link' }, 'Add free local or API judge ›')))
    } else {
      col.appendChild(Dom.el('p', { class: 'tm-score-tier' },
        Dom.el('span', { class: 'tm-score-note' }, `AI-judged · ${SCORE_WORDS.judgeTestLine(ctx.data.judge)}`)))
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
      Dom.el('span', {}, 'E'),
      Dom.el('span', {}, 'D 40'),
      Dom.el('span', {}, 'C 55'),
      Dom.el('span', {}, 'B 70'),
      Dom.el('span', {}, 'A 85+'))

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
      const delta = ScorePage.deltaFor(value, usual)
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
    col.appendChild(legend)
    return col
  }

  private static swatch(band: 'poor' | 'mid' | 'good', label: string): HTMLElement {
    return Dom.el('span', { class: 'tm-score-legend-item' },
      Dom.el('span', { class: `tm-score-swatch ${band}`, 'aria-hidden': 'true' }),
      label)
  }

  private static deltaFor(value: number | null, usual: number | null): { text: string; tone: 'good' | 'bad' | '' } | null {
    if (value === null || usual === null) return null
    const d = Math.round(value) - Math.round(usual)
    if (d > 0) return { text: `+${d} vs usual`, tone: 'good' }
    if (d < 0) return { text: `${d} vs usual`, tone: 'bad' }
    return { text: W.levelWithUsual, tone: '' }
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
    const valStr = valNum !== null ? String(valNum) : '—'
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

    const pulls = unmeasured ? [] : score.notes.filter((n) => n.toLowerCase().includes(label.toLowerCase()))
    if (selectedAxis === 'reliability' && !unmeasured && score.scope.kind === 'project') {
      const count = (id: string): number => ctx.data.failureModes.find((m) => m.id === id)?.count ?? 0
      const line = W.reliabilityPulls(count('tool_error'), count('loop'))
      if (line !== null) pulls.push(line)
    }
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, W.pullsDownHeading))
    if (pulls.length > 0) {
      for (const note of pulls) col.appendChild(Dom.el('p', { class: 'tm-score-note' }, note))
    } else {
      col.appendChild(Dom.el('p', { class: 'tm-score-note' }, W.nothingPullsDown(label)))
    }
    col.appendChild(Dom.el('p', { class: 'tm-score-why-link' },
      Dom.el('a', { href: ReportRouter.link('problems', 'causes'), class: 'tm-btn-link' }, `${W.causesLink} ›`)))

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

  private static buildTrend(ctx: PageContext, axis: AxisId, label: string): HTMLElement {
    const wrap = Dom.el('div', { class: 'tm-score-trend' })
    wrap.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, `${W.trendHeading}: ${label}`))
    const weeks = Object.keys(ctx.data.scoresByScope.week).sort()
      .map((key) => ({ key, value: ctx.data.scoresByScope.week[key]?.axes.find((a) => a.axis === axis)?.score ?? null }))
      .filter((w): w is { key: string; value: number } => w.value !== null)

    if (weeks.length < W.trendMinWeeks) {
      wrap.appendChild(Dom.el('p', { class: 'tm-score-note' }, W.trendNote(weeks.length)))
      return wrap
    }

    const { TREND_W: width, TREND_H: height, TREND_PAD: pad } = ScorePage
    const right = ScorePage.TREND_RIGHT
    const xAt = (i: number): number => pad + (i / (weeks.length - 1)) * (width - 2 * pad - right)
    const yAt = (v: number): number => pad + ((100 - v) / 100) * (height - 2 * pad)
    const svgAttrs = { viewBox: `0 0 ${width} ${height}`, class: 'tm-score-trend-svg', role: 'img', 'aria-label': `${label} by week` }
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
      // each week's value at its point: below the line when it would hit the top edge
      ...weeks.flatMap((w, i) => {
        const y = yAt(w.value)
        const ty = y - 10 < 8 ? y + 16 : y - 8
        const anchor = i === 0 ? 'start' : i === weeks.length - 1 ? 'end' : 'middle'
        return [
          Dom.svg('circle', { cx: String(xAt(i)), cy: String(y), r: '3', class: 'tm-score-trend-dot' }),
          Dom.svg('text', { x: String(xAt(i)), y: String(ty), 'text-anchor': anchor, class: 'tm-score-trend-val' }, document.createTextNode(String(Math.round(w.value)))),
        ]
      }))
    wrap.appendChild(svg)
    wrap.appendChild(Dom.el('p', { class: 'tm-score-note' }, weeks.map((w) => w.key).join(' · ')))

    const tableDetails = Dom.el('details', { class: 'tm-details tm-score-trend-details' },
      Dom.el('summary', {}, 'Show as a table'))
    const tbody = Dom.el('tbody')
    for (const w of weeks) {
      tbody.appendChild(Dom.el('tr', {},
        Dom.el('td', { class: 'tm-mono' }, w.key),
        Dom.el('td', { class: 'tm-mono' }, String(Math.round(w.value)))))
    }
    tableDetails.appendChild(Dom.el('table', { class: 'tm-table' },
      Dom.el('thead', {}, Dom.el('tr', {}, Dom.el('th', {}, 'Week'), Dom.el('th', {}, label))),
      tbody))
    wrap.appendChild(tableDetails)
    return wrap
  }
}
