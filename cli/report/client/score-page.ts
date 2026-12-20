import { Dom } from '../../viewer/client/dom'
import { AXIS_IDS, AXIS_LABELS, type AxisId } from '../../score/axis-id'
import type { AxisScore, ScoreResult } from '../../score/score-result'
import { MODE_LABELS, type TaskMode } from '../../score/task-mode'
import { HoverNote } from './hover-note'
import { MiniRadarSvg, type RadarPoint } from './mini-radar-svg'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { SCORING_MODE_OPTIONS, SCORE_WORDS } from './words/score-words'

type ScoreScopeKind = 'session' | 'project' | 'week'

interface ScoreViewState {
  scope: ScoreScopeKind
  selectedSessionId: string | null
  selectedWeekKey: string | null
  selectedAxis: AxisId | null
}

/** Score overview page matching Penpot board 04 (`#score`). */
export class ScorePage {
  private static readonly viewStates = new WeakMap<object, ScoreViewState>()

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = ScorePage.stateFor(ctx)
    const sessionKeys = Object.keys(ctx.data.scoresByScope.session)
    const weekKeys = Object.keys(ctx.data.scoresByScope.week)
    const activeScore = ScorePage.activeScore(ctx, view, sessionKeys, weekKeys)
    const roughJudge = SCORE_WORDS.isJudgeRough(ctx.data.judge)
    const judgeOff = activeScore !== null && activeScore.judgeId === ''

    const selectedAxis: AxisId = view.selectedAxis
      ?? activeScore?.weakest
      ?? activeScore?.axes.find((a) => a.score !== null)?.axis
      ?? 'focus'

    const selectAxis = (axis: AxisId): void => {
      view.selectedAxis = axis
      ctx.rerender()
    }

    const layout = Dom.el('div', { class: 'tm-grid-3' })
    layout.appendChild(ScorePage.buildSummaryColumn(ctx, view, activeScore, sessionKeys, weekKeys, judgeOff))
    layout.appendChild(ScorePage.buildRadarColumn(ctx, activeScore, roughJudge, selectAxis))
    layout.appendChild(ScorePage.buildDetailColumn(ctx, activeScore, selectedAxis, roughJudge, judgeOff, selectAxis))
    host.appendChild(layout)
  }

  private static stateFor(ctx: PageContext): ScoreViewState {
    let s = ScorePage.viewStates.get(ctx.state)
    if (!s) {
      s = { scope: 'project', selectedSessionId: null, selectedWeekKey: null, selectedAxis: null }
      ScorePage.viewStates.set(ctx.state, s)
    }
    return s
  }

  private static activeScore(
    ctx: PageContext,
    view: ScoreViewState,
    sessionKeys: string[],
    weekKeys: string[],
  ): ScoreResult | null {
    if (view.scope === 'session') {
      const id = view.selectedSessionId && view.selectedSessionId in ctx.data.scoresByScope.session
        ? view.selectedSessionId
        : sessionKeys[0]
      return id ? (ctx.data.scoresByScope.session[id] ?? null) : null
    }
    if (view.scope === 'week') {
      const key = view.selectedWeekKey && view.selectedWeekKey in ctx.data.scoresByScope.week
        ? view.selectedWeekKey
        : weekKeys[0]
      return key ? (ctx.data.scoresByScope.week[key] ?? null) : null
    }
    if (ctx.state.scoringMode === 'auto') return ctx.data.score
    return ctx.data.scoresByMode[ctx.state.scoringMode] ?? null
  }

  private static buildSummaryColumn(
    ctx: PageContext,
    view: ScoreViewState,
    score: ScoreResult | null,
    sessionKeys: string[],
    weekKeys: string[],
    judgeOff: boolean,
  ): HTMLElement {
    const col = Dom.el('section', { class: 'tm-score-summary' })
    col.appendChild(Dom.el('h2', { class: 'tm-page-h' }, 'Harness score'))

    const compositeText = score && score.composite !== null ? String(Math.round(score.composite)) : '—'
    const numRow = Dom.el('div', { class: 'tm-pill-row' },
      Dom.el('span', { class: 'tm-kpi-val accent' }, compositeText))
    if (score && score.grade !== null) {
      numRow.appendChild(Dom.el('span', { class: 'tm-kpi-val' }, score.grade))
      numRow.appendChild(Dom.el('span', { class: 'tm-muted' }, 'grade'))
    }
    col.appendChild(numRow)

    if (!score || score.composite === null) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'Not enough data to compute a score yet.'))
    } else {
      const meta = `out of 100 · grade ${score.grade ?? '—'} · ${ctx.data.periodLabel}`
      col.appendChild(Dom.el('p', { class: 'tm-muted' }, meta))
      if (ctx.data.usualScore !== null) {
        col.appendChild(Dom.el('p', { class: score.composite >= ctx.data.usualScore ? 'tm-good' : 'tm-warn' },
          SCORE_WORDS.deltaText(score.composite, ctx.data.usualScore)))
      }
      if (score.mode === 'research' || score.axes.some((a) => a.axis === 'quality' && a.dropped === 'not-in-mode')) {
        col.appendChild(Dom.el('p', { class: 'tm-muted' }, 'Quality is not used for Research.'))
      }
      if (score.earlyEstimate) {
        col.appendChild(Dom.el('div', { class: 'tm-pill-row' },
          Dom.el('span', { class: 'tm-dot warn' }),
          HoverNote.trigger(
            SCORE_WORDS.earlyEstimateTitle,
            SCORE_WORDS.earlyEstimateBody(score.counts.finishedTotal, score.counts.neededTotal),
            SCORE_WORDS.earlyEstimateTitle,
          ),
          Dom.el('span', { class: 'tm-muted' }, `${score.counts.finishedTotal} finished tasks so far. More tasks make it firmer.`)))
      }
      if (score.smallSample) {
        col.appendChild(Dom.el('div', { class: 'tm-pill-row' },
          Dom.el('span', { class: 'tm-dot warn' }),
          HoverNote.trigger(
            SCORE_WORDS.smallSampleTitle,
            SCORE_WORDS.smallSampleBody(score.counts.inScope, score.counts.neededScope),
            SCORE_WORDS.smallSampleTitle,
          )))
      }
    }

    if (judgeOff) {
      col.appendChild(Dom.el('p', { class: 'tm-banner' },
        Dom.el('span', {}, SCORE_WORDS.judgeOffNote, ' '),
        Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link' }, 'Turn on the AI check ›')))
    }

    // Scope switcher
    const scopeBar = Dom.el('div', { class: 'tm-pill-row', role: 'tablist', 'aria-label': 'Score scope' })
    for (const s of [
      { id: 'session' as const, label: 'Session' },
      { id: 'project' as const, label: 'Project' },
      { id: 'week' as const, label: 'Week' },
    ]) {
      const active = view.scope === s.id
      const btn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(active),
        'data-scope': s.id,
        class: active ? 'tm-btn-subtle active' : 'tm-btn-subtle',
      }, s.label)
      btn.addEventListener('click', () => {
        view.scope = s.id
        ctx.rerender()
      })
      scopeBar.appendChild(btn)
    }
    col.appendChild(scopeBar)

    col.appendChild(ScorePage.buildScopeList(ctx, view, sessionKeys, weekKeys))

    col.appendChild(Dom.el('p', { class: 'tm-muted' }, 'Export report: ',
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, '.md'),
      '   ',
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, 'HTML')))

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'What stands behind the score'))
    col.appendChild(Dom.el('p', { class: 'tm-good' }, Dom.el('span', { class: 'tm-dot good' }), 'Counted: loops, failures, tokens, tests'))
    col.appendChild(Dom.el('p', { class: 'tm-good' }, Dom.el('span', { class: 'tm-dot good' }), 'Checked: rules we verified by hand, 29 of 30 right'))
    col.appendChild(Dom.el('p', { class: 'tm-warn' },
      Dom.el('span', { class: 'tm-dot warn' }),
      `AI-judged: an AI reads each step. ${SCORE_WORDS.judgeTestLine(ctx.data.judge)}`))

    col.appendChild(Dom.el('p', {},
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, 'How the score is worked out ›')))

    return col
  }

  private static buildScopeList(
    ctx: PageContext,
    view: ScoreViewState,
    sessionKeys: string[],
    weekKeys: string[],
  ): HTMLElement {
    const list = Dom.el('div', { class: 'tm-score-scope-list' })
    if (view.scope === 'week') {
      if (weekKeys.length === 0) {
        list.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No weekly scores yet.'))
        return list
      }
      for (const key of weekKeys) {
        const sc = ctx.data.scoresByScope.week[key]
        const active = (view.selectedWeekKey ?? weekKeys[0]) === key
        const btn = Dom.el('button', {
          type: 'button',
          class: active ? 'tm-pop-link active' : 'tm-pop-link',
          'data-week-key': key,
        },
        Dom.el('span', {}, key),
        Dom.el('strong', {}, sc?.composite !== null && sc?.composite !== undefined ? String(Math.round(sc.composite)) : '—'))
        btn.addEventListener('click', () => {
          view.selectedWeekKey = key
          ctx.rerender()
        })
        list.appendChild(btn)
      }
      return list
    }

    if (sessionKeys.length === 0) {
      list.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No session scores yet.'))
      return list
    }
    sessionKeys.forEach((id, idx) => {
      const sc = ctx.data.scoresByScope.session[id]
      const label = ctx.data.sessionNames?.[id] ?? `S${idx + 1} ${id}`
      const active = view.scope === 'session' && (view.selectedSessionId ?? sessionKeys[0]) === id
      const btn = Dom.el('button', {
        type: 'button',
        class: active ? 'tm-pop-link active' : 'tm-pop-link',
        'data-session-id': id,
      },
      Dom.el('span', {}, label),
      Dom.el('strong', {}, sc?.composite !== null && sc?.composite !== undefined ? String(Math.round(sc.composite)) : '—'))
      btn.addEventListener('click', () => {
        view.scope = 'session'
        view.selectedSessionId = id
        ctx.rerender()
      })
      list.appendChild(btn)
    })
    return list
  }

  private static buildRadarColumn(
    ctx: PageContext,
    score: ScoreResult | null,
    roughJudge: boolean,
    onSelect: (axis: AxisId) => void,
  ): HTMLElement {
    const col = Dom.el('section', { class: 'tm-score-radar' })

    // Scoring mode dropdown
    const modeSelect = Dom.el('select', {
      class: 'tm-pop-input',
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
      ctx.state.set({ scoringMode: next })
      ctx.rerender()
    })

    col.appendChild(Dom.el('div', { class: 'tm-score-controls' },
      Dom.el('label', { class: 'tm-muted' }, 'Scoring mode'),
      modeSelect,
      Dom.el('p', { class: 'tm-muted' }, 'Picked from your tasks. Change it any time.')))

    // View switch: Against your history | Against public benchmarks
    const viewSwitch = Dom.el('div', { class: 'tm-pill-row' },
      Dom.el('span', { class: 'tm-btn-subtle active' }, 'Against your history'),
      Dom.el('a', {
        href: ReportRouter.link('score', 'benchmarks'),
        class: 'tm-btn-subtle',
      }, 'Against public benchmarks'))
    col.appendChild(viewSwitch)

    const radarPoints: RadarPoint[] = AXIS_IDS.map((axis) => {
      const ax = score?.axes.find((a) => a.axis === axis)
      return {
        axis,
        label: AXIS_LABELS[axis],
        value: ax?.score ?? null,
        usual: ctx.data.usualScore,
      }
    })
    col.appendChild(MiniRadarSvg.render(radarPoints, 320, onSelect))
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, 'Solid: this project   Dashed: your usual'))

    // Clickable axis readout list (keyboard & screen-reader friendly)
    const axisList = Dom.el('div', { class: 'tm-score-axes-list' })
    for (const axis of AXIS_IDS) {
      const ax = score?.axes.find((a) => a.axis === axis)
      const valText = ax?.score !== null && ax?.score !== undefined
        ? String(Math.round(ax.score))
        : (ax?.dropped === 'not-in-mode' ? 'not used' : 'not enough data yet')
      const trustLabel = ax?.dropped === 'not-in-mode'
        ? 'not used'
        : ax ? SCORE_WORDS.trustWord(ax.trust, ax.judgeId, roughJudge) : 'not enough data yet'
      const btn = Dom.el('button', {
        type: 'button',
        class: 'tm-pop-link',
        'data-axis-select': axis,
      },
      Dom.el('span', {}, AXIS_LABELS[axis]),
      Dom.el('strong', {}, valText),
      Dom.el('span', { class: 'tm-muted' }, trustLabel))
      btn.addEventListener('click', () => onSelect(axis))
      axisList.appendChild(btn)
    }
    col.appendChild(axisList)

    if (score) {
      const scoredCount = score.axes.filter((a) => a.score !== null).length
      const missingAxes = score.axes.filter((a) => a.score === null)
      if (missingAxes.length > 0) {
        const cap = Dom.el('p', { class: 'tm-muted' }, `The score uses ${scoredCount} of 6 axes. `)
        const autonomyMissing = missingAxes.find((a) => a.axis === 'autonomy' && a.dropped === 'no-data')
        if (autonomyMissing) {
          cap.appendChild(Dom.el('a', {
            href: ReportRouter.link('settings', 'privacy'),
            class: 'tm-btn-link',
          }, SCORE_WORDS.axisMissingNote('autonomy')))
        }
        for (const m of missingAxes) {
          if (m.dropped === 'not-in-mode') {
            cap.appendChild(Dom.el('span', {}, ` ${AXIS_LABELS[m.axis]} is not used for ${MODE_LABELS[score.mode]}.`))
          }
        }
        col.appendChild(cap)
      }
    }

    return col
  }

  private static buildDetailColumn(
    ctx: PageContext,
    score: ScoreResult | null,
    selectedAxis: AxisId,
    roughJudge: boolean,
    judgeOff: boolean,
    onSelect: (axis: AxisId) => void,
  ): HTMLElement {
    const col = Dom.el('aside', { class: 'tm-score-detail' })
    const ax: AxisScore | undefined = score?.axes.find((a) => a.axis === selectedAxis)
    const valStr = ax?.score !== null && ax?.score !== undefined ? String(Math.round(ax.score)) : '—'

    col.appendChild(Dom.el('h2', { class: 'tm-page-h' }, `${AXIS_LABELS[selectedAxis]} ${valStr}`))

    if (score?.weakest === selectedAxis && ax?.score !== null && ax?.score !== undefined) {
      const deltaPart = ctx.data.usualScore !== null
        ? `, and ${SCORE_WORDS.deltaText(ax.score, ctx.data.usualScore)}.`
        : '.'
      col.appendChild(Dom.el('p', { class: 'tm-muted' }, `Your lowest axis${deltaPart}`))
    }

    if (ax?.dropped === 'not-in-mode' && score) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, `${AXIS_LABELS[selectedAxis]} is not used for ${MODE_LABELS[score.mode]}.`))
    } else if (!ax || ax.score === null) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'not enough data yet'))
    }

    col.appendChild(Dom.el('p', {}, SCORE_WORDS.axisSummary(selectedAxis)))

    // Contributing failure modes / signals with Why? links
    const findingsLink = ReportRouter.link('problems', 'findings', undefined, { axis: selectedAxis })
    for (const fm of ctx.data.failureModes.slice(0, 3)) {
      col.appendChild(Dom.el('div', { class: 'tm-pop-row' },
        Dom.el('span', {}, fm.name),
        Dom.el('span', { class: 'tm-muted' }, `${fm.count} times`),
        Dom.el('a', { href: findingsLink, class: 'tm-btn-link' }, 'Why?')))
    }

    col.appendChild(Dom.el('p', {},
      Dom.el('a', { href: findingsLink, class: 'tm-btn-link' }, 'See why it keeps happening ›')))

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, `Where ${AXIS_LABELS[selectedAxis]} ${valStr} comes from`))

    col.appendChild(Dom.el('p', {}, Dom.el('span', { class: 'tm-dot good' }), Dom.el('strong', { class: 'tm-good' }, 'Counted')))
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, 'Signals are counted straight from recorded steps.'))

    col.appendChild(Dom.el('p', {}, Dom.el('span', { class: 'tm-dot good' }), Dom.el('strong', { class: 'tm-good' }, 'Checked')))
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, 'The loop rule was verified by hand: 29 of 30 right.'))

    col.appendChild(Dom.el('p', {}, Dom.el('span', { class: 'tm-dot warn' }), Dom.el('strong', { class: 'tm-warn' }, 'AI-judged, opt in')))
    col.appendChild(Dom.el('p', { class: 'tm-muted' },
      roughJudge
        ? `An AI reads each step and answers whether it serves the task goal. ${SCORE_WORDS.judgeTestLine(ctx.data.judge)}. Marked rough until it reaches 29.`
        : `An AI reads each step and answers whether it serves the task goal. ${SCORE_WORDS.judgeTestLine(ctx.data.judge)}.`))

    col.appendChild(Dom.el('p', { class: 'tm-muted' },
      `Recording and counting use 0 tokens. The AI check used about ${SCORE_WORDS.formatTokens(ctx.data.judge.tokensUsed)} tokens.`))

    const judgeLabel = judgeOff || !ctx.data.judge.active ? 'Off' : ctx.data.judge.activeLabel
    col.appendChild(Dom.el('p', {},
      'Judge: ',
      Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link' }, judgeLabel)))

    col.appendChild(Dom.el('p', {},
      Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link' }, 'Turn on the AI check ›')))

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'Other axes'))
    for (const axis of AXIS_IDS) {
      if (axis === selectedAxis) continue
      const other = score?.axes.find((a) => a.axis === axis)
      const val = other?.score !== null && other?.score !== undefined ? String(Math.round(other.score)) : '—'
      const row = Dom.el('button', { type: 'button', class: 'tm-pop-link' },
        Dom.el('span', {}, AXIS_LABELS[axis]),
        Dom.el('strong', {}, val))
      row.addEventListener('click', () => onSelect(axis))
      col.appendChild(row)
    }

    return col
  }
}
