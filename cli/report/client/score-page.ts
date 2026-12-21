import { Dom } from '../../viewer/client/dom'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { AXIS_IDS, AXIS_LABELS, type AxisId } from '../../score/axis-id'
import { ModeWeightTable } from '../../score/mode-weight-table'
import type { AxisScore, ScoreResult } from '../../score/score-result'
import { MODE_LABELS, type TaskMode } from '../../score/task-mode'
import { BenchmarkMetrics } from './benchmark-metrics'
import { HoverNote } from './hover-note'
import { MiniRadarSvg, type RadarPoint } from './mini-radar-svg'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { BENCHMARK_AREA, BENCHMARK_SHORT_INTERPRET, SCORING_MODE_OPTIONS, SCORE_WORDS } from './words/score-words'

type ScoreScopeKind = 'session' | 'project' | 'path' | 'week' | 'task'
type ScoreCenterView = 'history' | 'benchmarks'

interface ScoreViewState {
  scope: ScoreScopeKind
  centerView: ScoreCenterView
  selectedProjectId: string | null
  selectedPathKey: string | null
  selectedSessionId: string | null
  selectedWeekKey: string | null
  selectedTaskId: string | null
  selectedAxis: AxisId | null
  showAxisTable: boolean
}

/** Score overview page closely matching Penpot board 04 (`#score`). */
export class ScorePage {
  private static readonly viewStates = new WeakMap<object, ScoreViewState>()

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = ScorePage.stateFor(ctx)
    const projectMap = ScorePage.projectMap(ctx)
    const projectKeys = Object.keys(projectMap)
    const pathMap = ctx.data.scoresByScope.path ?? {}
    const pathKeys = Object.keys(pathMap)
    const sessionKeys = Object.keys(ctx.data.scoresByScope.session)
    const weekKeys = Object.keys(ctx.data.scoresByScope.week)
    const taskMap = ctx.data.scoresByScope.task ?? {}
    const taskKeys = Object.keys(taskMap)
    const activeScore = ScorePage.activeScore(ctx, view, projectMap, projectKeys, pathMap, pathKeys, sessionKeys, weekKeys, taskMap, taskKeys)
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

    const layout = Dom.el('div', { class: 'tm-score-layout' })
    layout.appendChild(ScorePage.buildSummaryColumn(ctx, view, activeScore, projectMap, projectKeys, pathMap, pathKeys, sessionKeys, weekKeys, taskMap, taskKeys, judgeOff))
    layout.appendChild(ScorePage.buildRadarColumn(ctx, view, activeScore, roughJudge, selectAxis))
    layout.appendChild(ScorePage.buildDetailColumn(ctx, activeScore, selectedAxis, roughJudge, judgeOff, selectAxis))
    host.appendChild(layout)
  }

  private static projectMap(ctx: PageContext): Record<string, ScoreResult | null> {
    const raw = ctx.data.scoresByScope.project
    if (raw && Object.keys(raw).length > 0) return raw
    return ctx.data.caseName ? { [ctx.data.caseName]: ctx.data.score } : {}
  }

  private static stateFor(ctx: PageContext): ScoreViewState {
    let s = ScorePage.viewStates.get(ctx.state)
    if (!s) {
      const qScope = ctx.route.query?.scope
      const initScope: ScoreScopeKind = (qScope === 'path' || qScope === 'session' || qScope === 'week' || qScope === 'task') ? qScope : 'project'
      s = {
        scope: initScope,
        centerView: 'history',
        selectedProjectId: null,
        selectedPathKey: ctx.route.query?.path ?? null,
        selectedSessionId: null,
        selectedWeekKey: null,
        selectedTaskId: null,
        selectedAxis: null,
        showAxisTable: false,
      }
      ScorePage.viewStates.set(ctx.state, s)
    } else if (ctx.route.query?.scope === 'path' && ctx.route.query?.path) {
      s.scope = 'path'
      s.selectedPathKey = ctx.route.query.path
    }
    return s
  }

  private static activeScore(
    ctx: PageContext,
    view: ScoreViewState,
    projectMap: Record<string, ScoreResult | null>,
    projectKeys: string[],
    pathMap: Record<string, ScoreResult | null>,
    pathKeys: string[],
    sessionKeys: string[],
    weekKeys: string[],
    taskMap: Record<string, ScoreResult | null>,
    taskKeys: string[],
  ): ScoreResult | null {
    if (view.scope === 'path') {
      const key = view.selectedPathKey && view.selectedPathKey in pathMap
        ? view.selectedPathKey
        : pathKeys[0]
      return key ? (pathMap[key] ?? null) : null
    }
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
    if (view.scope === 'task') {
      const key = view.selectedTaskId && view.selectedTaskId in taskMap
        ? view.selectedTaskId
        : taskKeys[0]
      return key ? (taskMap[key] ?? null) : null
    }
    if (ctx.state.scoringMode !== 'auto') {
      return ctx.data.scoresByMode[ctx.state.scoringMode] ?? null
    }
    if (view.selectedProjectId && view.selectedProjectId in projectMap) {
      return projectMap[view.selectedProjectId] ?? null
    }
    return ctx.data.score ?? (projectKeys[0] ? projectMap[projectKeys[0]] ?? null : null)
  }

  private static toneClass(value: number | null): string {
    if (value === null) return 'tm-muted'
    if (value >= 70) return 'tm-good'
    if (value >= 55) return 'tm-warn'
    return 'tm-bad'
  }

  private static buildSummaryColumn(
    ctx: PageContext,
    view: ScoreViewState,
    score: ScoreResult | null,
    projectMap: Record<string, ScoreResult | null>,
    projectKeys: string[],
    pathMap: Record<string, ScoreResult | null>,
    pathKeys: string[],
    sessionKeys: string[],
    weekKeys: string[],
    taskMap: Record<string, ScoreResult | null>,
    taskKeys: string[],
    judgeOff: boolean,
  ): HTMLElement {
    const col = Dom.el('section', { class: 'tm-score-summary' })
    const scopeTitle = view.scope === 'project'
      ? (view.selectedProjectId ? `Project · ${view.selectedProjectId}` : 'Harness score (overall)')
      : view.scope === 'path'
        ? 'Path harness score'
        : view.scope === 'session'
          ? 'Session harness score'
          : view.scope === 'week'
            ? 'Weekly harness score'
            : 'Task harness score'
    col.appendChild(Dom.el('h2', { class: 'tm-score-heading' }, scopeTitle))

    const compositeText = score && score.composite !== null ? String(Math.round(score.composite)) : '—'
    const heroRow = Dom.el('div', { class: 'tm-score-hero' },
      Dom.el('span', { class: 'tm-score-big' }, compositeText))
    if (score && score.grade !== null) {
      heroRow.appendChild(Dom.el('span', { class: 'tm-score-grade' }, score.grade))
      heroRow.appendChild(Dom.el('span', { class: 'tm-score-grade-lbl' }, 'grade'))
    }
    col.appendChild(heroRow)

    if (!score || score.composite === null) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'Not enough data to compute a score yet.'))
    } else {
      const val = Math.round(score.composite)
      const meta = `out of 100 · grade ${score.grade ?? '—'} · ${ctx.data.periodLabel}`
      col.appendChild(Dom.el('p', { class: 'tm-score-meta' }, meta))
      col.appendChild(ScorePage.buildGradeScale(val, ctx.data.usualScore))
      if (ctx.data.usualScore !== null) {
        col.appendChild(Dom.el('p', { class: `tm-score-delta ${score.composite >= ctx.data.usualScore ? 'tm-good' : 'tm-warn'}` },
          SCORE_WORDS.deltaText(score.composite, ctx.data.usualScore)))
      }
      if (score.weakest) {
        const wAx = score.axes.find((a) => a.axis === score.weakest)
        if (wAx?.score !== null && wAx?.score !== undefined && wAx.score < 65) {
          col.appendChild(Dom.el('p', { class: 'tm-score-note' },
            `${AXIS_LABELS[score.weakest]} (${Math.round(wAx.score)}) pulls this score down most.`))
        }
      }
      if (score.mode === 'research' || score.axes.some((a) => a.axis === 'quality' && a.dropped === 'not-in-mode')) {
        col.appendChild(Dom.el('p', { class: 'tm-score-note' }, 'Quality is not used for Research.'))
      }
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
        col.appendChild(Dom.el('div', { class: 'tm-score-flag' },
          Dom.el('span', { class: 'tm-dot warn' }),
          HoverNote.trigger(
            SCORE_WORDS.smallSampleTitle,
            SCORE_WORDS.smallSampleBody(score.counts.inScope, score.counts.neededScope),
            SCORE_WORDS.smallSampleTitle,
          )))
      }
    }

    if (judgeOff) {
      col.appendChild(Dom.el('div', { class: 'tm-score-tier' },
        Dom.el('span', { class: 'tm-dot warn', 'aria-hidden': 'true' }),
        Dom.el('span', { class: 'tm-score-note' }, SCORE_WORDS.judgeOffNote, ' '),
        Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link', style: 'font-size: 12px;' }, 'Add free local or API judge ›')))
    } else if (score) {
      col.appendChild(Dom.el('div', { class: 'tm-score-tier' },
        Dom.el('span', { class: 'tm-dot good', 'aria-hidden': 'true' }),
        Dom.el('span', { class: 'tm-score-note' }, `AI-judged · ${SCORE_WORDS.judgeTestLine(ctx.data.judge)}`)))
    }

    // Scope switcher (underline tabs, fixed container below so layout never shifts)
    const scopeBar = Dom.el('div', { class: 'tm-score-scope-tabs', role: 'tablist', 'aria-label': 'Score scope' })
    for (const s of [
      { id: 'project' as const, label: 'Project' },
      { id: 'path' as const, label: 'Path' },
      { id: 'session' as const, label: 'Session' },
      { id: 'week' as const, label: 'Week' },
      { id: 'task' as const, label: 'Task' },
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

    const listCaption = view.scope === 'project'
      ? 'Project scores (click to inspect)'
      : view.scope === 'path'
        ? 'Key-step path scores (click to inspect)'
        : view.scope === 'week'
          ? 'Weekly composite scores'
          : view.scope === 'task'
            ? 'Task scores (single-task view)'
            : 'Session scores (click to inspect)'
    col.appendChild(Dom.el('span', { class: 'tm-score-list-caption' }, listCaption))
    col.appendChild(ScorePage.buildScopeList(ctx, view, projectMap, projectKeys, pathMap, pathKeys, sessionKeys, weekKeys, taskMap, taskKeys))

    if (view.scope === 'path') {
      const activePath = view.selectedPathKey && view.selectedPathKey in pathMap ? view.selectedPathKey : pathKeys[0]
      if (activePath) {
        col.appendChild(Dom.el('p', { class: 'tm-score-note', style: 'margin-top: 4px;' },
          Dom.el('a', {
            class: 'tm-btn-link',
            href: ReportRouter.link('work', 'tasks', undefined, { path: activePath }),
          }, 'Open tasks on this path ›')))
      }
    }

    if (view.scope === 'task') {
      const activeTask = view.selectedTaskId && view.selectedTaskId in taskMap ? view.selectedTaskId : taskKeys[0]
      if (activeTask) {
        col.appendChild(Dom.el('p', { class: 'tm-score-note', style: 'margin-top: 4px;' },
          Dom.el('a', {
            class: 'tm-btn-link',
            href: ReportRouter.link('work', 'tasks', undefined, { task: activeTask }),
          }, 'Open selected task ›')))
      }
    }

    col.appendChild(Dom.el('p', { class: 'tm-score-export' }, 'Export report: ',
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, '.md'),
      '   ',
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, 'HTML')))

    const behindDetails = Dom.el('details', { class: 'tm-details tm-score-behind' },
      Dom.el('summary', {}, 'What stands behind the score'),
      Dom.el('p', { class: 'tm-score-note' },
        'Combines direct step counts (loops, failures, tokens, tests), hand-checked rules (29 of 30 right), and an optional AI step check. ',
        SCORE_WORDS.judgeTestLine(ctx.data.judge)))
    col.appendChild(behindDetails)

    col.appendChild(Dom.el('p', { class: 'tm-score-method-link' },
      Dom.el('a', { href: ReportRouter.link('score', 'method'), class: 'tm-btn-link' }, 'How the score is worked out ›')))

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

  private static buildScopeList(
    ctx: PageContext,
    view: ScoreViewState,
    projectMap: Record<string, ScoreResult | null>,
    projectKeys: string[],
    pathMap: Record<string, ScoreResult | null>,
    pathKeys: string[],
    sessionKeys: string[],
    weekKeys: string[],
    taskMap: Record<string, ScoreResult | null>,
    taskKeys: string[],
  ): HTMLElement {
    const list = Dom.el('div', { class: 'tm-score-scope-list' })
    if (view.scope === 'path') {
      if (pathKeys.length === 0) {
        list.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No path scores yet.'))
        return list
      }
      for (const pKey of pathKeys) {
        const sc = pathMap[pKey]
        const val = sc?.composite !== null && sc?.composite !== undefined ? Math.round(sc.composite) : null
        const count = sc?.counts.inScope ?? 0
        const active = (view.selectedPathKey ?? pathKeys[0]) === pKey
        const btn = Dom.el('button', {
          type: 'button',
          class: active ? 'tm-score-scope-row active' : 'tm-score-scope-row',
          'data-path-key': pKey,
          title: `${pKey} (${count} ${count === 1 ? 'task' : 'tasks'})`,
        },
        Dom.el('span', { class: 'tm-score-scope-name' }, pKey),
        Dom.el('strong', { class: ScorePage.toneClass(val) }, val !== null ? String(val) : '—'))
        btn.addEventListener('click', () => {
          view.scope = 'path'
          view.selectedPathKey = pKey
          ctx.rerender()
        })
        list.appendChild(btn)
      }
      return list
    }
    if (view.scope === 'project') {
      if (projectKeys.length === 0) {
        list.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No project scores yet.'))
        return list
      }
      for (const pid of projectKeys) {
        const sc = projectMap[pid]
        const val = sc?.composite !== null && sc?.composite !== undefined ? Math.round(sc.composite) : null
        const active = (view.selectedProjectId ?? projectKeys[0]) === pid
        const btn = Dom.el('button', {
          type: 'button',
          class: active ? 'tm-score-scope-row active' : 'tm-score-scope-row',
          'data-project-id': pid,
        },
        Dom.el('span', { class: 'tm-score-scope-name', title: pid }, pid),
        Dom.el('strong', { class: ScorePage.toneClass(val) }, val !== null ? String(val) : '—'))
        btn.addEventListener('click', () => {
          view.scope = 'project'
          view.selectedProjectId = pid
          ctx.state.set({ scoringMode: 'auto' })
          ctx.rerender()
        })
        list.appendChild(btn)
      }
      return list
    }

    if (view.scope === 'week') {
      if (weekKeys.length === 0) {
        list.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No weekly scores yet.'))
        return list
      }
      for (const key of weekKeys) {
        const sc = ctx.data.scoresByScope.week[key]
        const val = sc?.composite !== null && sc?.composite !== undefined ? Math.round(sc.composite) : null
        const active = (view.selectedWeekKey ?? weekKeys[0]) === key
        const btn = Dom.el('button', {
          type: 'button',
          class: active ? 'tm-score-scope-row active' : 'tm-score-scope-row',
          'data-week-key': key,
        },
        Dom.el('span', { class: 'tm-score-scope-name' }, key),
        Dom.el('strong', { class: ScorePage.toneClass(val) }, val !== null ? String(val) : '—'))
        btn.addEventListener('click', () => {
          view.selectedWeekKey = key
          ctx.rerender()
        })
        list.appendChild(btn)
      }
      return list
    }

    if (view.scope === 'task') {
      if (taskKeys.length === 0) {
        list.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No task scores yet.'))
        return list
      }
      const promptMap = new Map<string, string>()
      for (const e of ctx.data.events) {
        if (e.event_type === 'user_prompt' && e.intent.trim() !== '') {
          const k = TaskTags.key(e)
          if (!promptMap.has(k)) promptMap.set(k, e.intent.trim())
        }
      }
      for (const key of taskKeys) {
        const sc = taskMap[key]
        const val = sc?.composite !== null && sc?.composite !== undefined ? Math.round(sc.composite) : null
        const label = promptMap.get(key) ?? key
        const active = (view.selectedTaskId ?? taskKeys[0]) === key
        const btn = Dom.el('button', {
          type: 'button',
          class: active ? 'tm-score-scope-row active' : 'tm-score-scope-row',
          'data-task-id': key,
        },
        Dom.el('span', { class: 'tm-score-scope-name', title: label }, label),
        Dom.el('strong', { class: ScorePage.toneClass(val) }, val !== null ? String(val) : '—'))
        btn.addEventListener('click', () => {
          view.scope = 'task'
          view.selectedTaskId = key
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
      const val = sc?.composite !== null && sc?.composite !== undefined ? Math.round(sc.composite) : null
      const rawName = ctx.data.sessionNames?.[id]
      const label = rawName ?? `S${idx + 1} ${id.slice(0, 8)}`
      const active = view.scope === 'session' && (view.selectedSessionId ?? sessionKeys[0]) === id
      const btn = Dom.el('button', {
        type: 'button',
        class: active ? 'tm-score-scope-row active' : 'tm-score-scope-row',
        'data-session-id': id,
      },
      Dom.el('span', { class: 'tm-score-scope-name', title: label }, label),
      Dom.el('strong', { class: ScorePage.toneClass(val) }, val !== null ? String(val) : '—'))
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
    view: ScoreViewState,
    score: ScoreResult | null,
    roughJudge: boolean,
    onSelect: (axis: AxisId) => void,
  ): HTMLElement {
    const col = Dom.el('section', { class: 'tm-score-radar' })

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

    const effectiveMode = ctx.state.scoringMode === 'auto'
      ? (score?.mode ?? 'build')
      : ctx.state.scoringMode
    const weights = new ModeWeightTable().weights(effectiveMode)
    const topWeights = AXIS_IDS
      .map((a) => ({ label: AXIS_LABELS[a], w: weights[a] }))
      .filter((x) => x.w > 0)
      .sort((a, b) => b.w - a.w)
      .slice(0, 3)
      .map((x) => `${x.label} ${x.w}%`)
      .join(', ')
    const modeHint = ctx.state.scoringMode === 'auto'
      ? `Reweights the 6 areas by task type (currently ${MODE_LABELS[effectiveMode]}: ${topWeights}).`
      : `Weighted for ${MODE_LABELS[effectiveMode]} (${topWeights}).`

    const modeWrap = Dom.el('div', { class: 'tm-score-mode-wrap' },
      Dom.el('span', { class: 'tm-score-note' }, 'Scoring mode'),
      modeSelect,
      Dom.el('span', { class: 'tm-score-mode-hint' }, modeHint))

    const histBtn = Dom.el('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(view.centerView === 'history'),
      'data-score-view': 'history',
      class: view.centerView === 'history' ? 'tm-pop-tab active' : 'tm-pop-tab',
    }, 'Against your history')
    histBtn.addEventListener('click', () => {
      view.centerView = 'history'
      ctx.rerender()
    })

    const benchBtn = Dom.el('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(view.centerView === 'benchmarks'),
      'data-score-view': 'benchmarks',
      class: view.centerView === 'benchmarks' ? 'tm-pop-tab active' : 'tm-pop-tab',
    }, 'Against public benchmarks')
    benchBtn.addEventListener('click', () => {
      view.centerView = 'benchmarks'
      ctx.rerender()
    })

    const viewSwitch = Dom.el('div', { class: 'tm-score-view-tabs', role: 'tablist', 'aria-label': 'Comparison view' },
      histBtn, benchBtn)

    col.appendChild(Dom.el('div', { class: 'tm-score-center-bar' }, modeWrap, viewSwitch))

    if (view.centerView === 'benchmarks') {
      col.appendChild(ScorePage.buildInlineBenchmarks(ctx))
      return col
    }

    const selectedAxis = view.selectedAxis
      ?? score?.weakest
      ?? score?.axes.find((a) => a.score !== null)?.axis
      ?? 'focus'

    const radarPoints: RadarPoint[] = AXIS_IDS.map((axis) => {
      const ax = score?.axes.find((a) => a.axis === axis)
      const trustLabel = ax?.dropped === 'not-in-mode'
        ? 'not used'
        : ax ? SCORE_WORDS.trustWord(ax.trust, ax.judgeId, roughJudge) : 'not enough data yet'
      return {
        axis,
        label: AXIS_LABELS[axis],
        value: ax?.score ?? null,
        usual: ctx.data.usualScore,
        trust: trustLabel,
        selected: axis === selectedAxis,
        note: ax?.dropped === 'not-in-mode' ? 'not used' : 'not enough data yet',
        definition: SCORE_WORDS.axisSummary(axis),
      }
    })

    const hoverReadout = Dom.el('p', { class: 'tm-score-hover-readout', 'aria-live': 'polite' },
      'Hover any area for its definition, or click to inspect.')
    const radarSvg = MiniRadarSvg.render(radarPoints, 320, onSelect, {
      detailed: true,
      onHover: (pt) => {
        if (!pt) {
          hoverReadout.textContent = 'Hover any area for its definition, or click to inspect.'
          return
        }
        const def = pt.definition ? ` — ${pt.definition}` : ''
        if (pt.value === null) {
          hoverReadout.textContent = `${pt.label}: ${pt.note ?? 'not enough data yet'}${def}`
          return
        }
        const delta = pt.usual !== null ? ` (usual ${Math.round(pt.usual)})` : ''
        hoverReadout.textContent = `${pt.label} ${Math.round(pt.value)}/100${delta}${def}`
      },
    })

    const radarWrap = Dom.el('div', { class: 'tm-score-radar-wrap' }, radarSvg)
    col.appendChild(radarWrap)
    col.appendChild(Dom.el('p', { class: 'tm-score-legend' }, 'Solid: this project   Dashed: your usual'))
    col.appendChild(hoverReadout)

    // Collapsible axis numbers table (kept for click inspection & keyboard access)
    const tableDetails = Dom.el('details', { class: 'tm-details tm-score-table-details' },
      Dom.el('summary', {}, 'Show axis numbers'))
    if (view.showAxisTable) tableDetails.setAttribute('open', '')
    tableDetails.addEventListener('toggle', () => {
      view.showAxisTable = tableDetails.attributes.open !== undefined
    })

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
        class: axis === selectedAxis ? 'tm-score-axis-row active' : 'tm-score-axis-row',
        'data-axis-select': axis,
      },
      Dom.el('span', {}, AXIS_LABELS[axis]),
      Dom.el('strong', { class: ScorePage.toneClass(ax?.score ?? null) }, valText),
      Dom.el('span', { class: 'tm-muted' }, trustLabel))
      btn.addEventListener('click', () => onSelect(axis))
      axisList.appendChild(btn)
    }
    tableDetails.appendChild(axisList)
    col.appendChild(tableDetails)

    if (score) {
      const scoredCount = score.axes.filter((a) => a.score !== null).length
      const missingAxes = score.axes.filter((a) => a.score === null)
      if (missingAxes.length > 0) {
        const cap = Dom.el('p', { class: 'tm-score-caption' }, `The score uses ${scoredCount} of 6 axes. `)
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

  private static buildInlineBenchmarks(ctx: PageContext): HTMLElement {
    const wrap = Dom.el('div', { class: 'tm-score-inline-bench' })
    wrap.appendChild(Dom.el('p', { class: 'tm-score-note' },
      Dom.el('strong', { style: 'color: var(--ink);' }, 'How to read this: '),
      'Same unit on both sides (% to %, minutes to minutes), but public tests are fixed hard lab exams while your numbers come from everyday work. Track your own week-over-week trend.'))

    if (!ctx.data.benchmarks || ctx.data.benchmarks.benchmarks.length === 0) {
      wrap.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'No benchmark reference data bundled.'))
    } else {
      const tbody = Dom.el('tbody')
      for (const info of ctx.data.benchmarks.benchmarks) {
        const pt = ctx.data.benchmarks.points.find((p) => p.benchmark === info.id)
        if (!pt) continue
        const publicVal = pt.kind === 'minutes' ? `${pt.value} min` : `${pt.value}%`
        const area = BENCHMARK_AREA[info.id] ?? 'Other'
        const yourMetric = BenchmarkMetrics.forBenchmark(info.id, ctx.events, ctx.data.config)
        const hint = BENCHMARK_SHORT_INTERPRET[info.id] ?? ''
        tbody.appendChild(Dom.el('tr', {},
          Dom.el('td', {}, Dom.el('strong', {}, info.name), Dom.el('div', { class: 'tm-score-note' }, area)),
          Dom.el('td', { class: 'tm-mono' }, publicVal, Dom.el('div', { class: 'tm-score-note' }, pt.subject)),
          Dom.el('td', {},
            Dom.el('div', { class: 'tm-mono', style: 'font-weight: 600;' }, yourMetric.headline),
            ...(hint ? [Dom.el('div', { class: 'tm-score-note' }, hint)] : []))))
      }
      wrap.appendChild(Dom.el('table', { class: 'tm-table' },
        Dom.el('thead', {}, Dom.el('tr', {},
          Dom.el('th', {}, 'Public test'),
          Dom.el('th', {}, 'Model result'),
          Dom.el('th', {}, 'Your own work (same unit)'))),
        tbody))
      if (ctx.data.benchmarks.points.some((p) => p.demo)) {
        wrap.appendChild(Dom.el('p', { class: 'tm-score-note' },
          'Demo point A values above are placeholders for layout, not real vendor scores.'))
      }
    }

    wrap.appendChild(Dom.el('p', { class: 'tm-score-inline-bench-foot' },
      Dom.el('a', { href: ReportRouter.link('score', 'benchmarks'), class: 'tm-btn-link' }, 'Open full guide & benchmark details ›')))
    return wrap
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
    const valNum = ax?.score !== null && ax?.score !== undefined ? Math.round(ax.score) : null
    const valStr = valNum !== null ? String(valNum) : '—'
    const dotCls = valNum === null ? 'tm-dot' : valNum >= 70 ? 'tm-dot good' : valNum >= 55 ? 'tm-dot warn' : 'tm-dot bad'

    col.appendChild(Dom.el('h2', { class: 'tm-score-detail-h' },
      Dom.el('span', { class: dotCls, 'aria-hidden': 'true' }),
      `${AXIS_LABELS[selectedAxis]} ${valStr}`))

    if (score?.weakest === selectedAxis && valNum !== null) {
      const deltaPart = ctx.data.usualScore !== null
        ? `, and ${SCORE_WORDS.deltaText(valNum, ctx.data.usualScore)}.`
        : '.'
      col.appendChild(Dom.el('p', { class: 'tm-score-note' }, `Your lowest axis${deltaPart}`))
    }

    if (ax?.dropped === 'not-in-mode' && score) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, `${AXIS_LABELS[selectedAxis]} is not used for ${MODE_LABELS[score.mode]}.`))
    } else if (valNum === null) {
      col.appendChild(Dom.el('p', { class: 'tm-empty-note' }, 'Not enough recorded data yet.'))
    } else if (valNum === 0) {
      col.appendChild(Dom.el('p', { class: 'tm-score-note' }, 'Scored 0 from the current failures in this scope — check the causes below.'))
    }

    col.appendChild(Dom.el('p', { class: 'tm-score-axis-desc' }, SCORE_WORDS.axisSummary(selectedAxis)))

    const findingsLink = ReportRouter.link('problems', 'findings', undefined, { axis: selectedAxis })
    const causes = Dom.el('div', { class: 'tm-score-causes' })
    for (const fm of ctx.data.failureModes.slice(0, 3)) {
      causes.appendChild(Dom.el('div', { class: 'tm-pop-row' },
        Dom.el('span', {}, fm.name),
        Dom.el('span', { class: 'tm-muted', style: 'white-space: nowrap;' }, `${fm.count} times`),
        Dom.el('a', { href: findingsLink, class: 'tm-btn-link', style: 'white-space: nowrap;' }, 'Why?')))
    }
    col.appendChild(causes)

    col.appendChild(Dom.el('p', { class: 'tm-score-why-link' },
      Dom.el('a', { href: findingsLink, class: 'tm-btn-link' }, 'See why it keeps happening ›')))

    const trustSummary = ax ? SCORE_WORDS.trustWord(ax.trust, ax.judgeId, roughJudge) : 'not enough data yet'
    const judgeLabel = judgeOff || !ctx.data.judge.active ? 'Off' : ctx.data.judge.activeLabel
    const sourceDetails = Dom.el('details', { class: 'tm-details tm-score-source-details' },
      Dom.el('summary', {}, `Where ${AXIS_LABELS[selectedAxis]} comes from (${trustSummary})`),
      Dom.el('p', { class: 'tm-score-note' },
        roughJudge
          ? `Direct counts + verified loop rule (29/30 right). AI check used ~${SCORE_WORDS.formatTokens(ctx.data.judge.tokensUsed)} tokens (${SCORE_WORDS.judgeTestLine(ctx.data.judge)}).`
          : `Direct counts + verified loop rule (29/30 right). AI check used ~${SCORE_WORDS.formatTokens(ctx.data.judge.tokensUsed)} tokens.`),
      Dom.el('p', { class: 'tm-score-note' },
        'Judge: ',
        Dom.el('a', { href: ReportRouter.link('settings', 'judge'), class: 'tm-btn-link' }, judgeLabel)))
    col.appendChild(sourceDetails)

    col.appendChild(Dom.el('hr', { class: 'tm-divider tm-score-divider' }))
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'Other axes'))
    const others = Dom.el('div', { class: 'tm-score-others' })
    for (const axis of AXIS_IDS) {
      if (axis === selectedAxis) continue
      const other = score?.axes.find((a) => a.axis === axis)
      const oVal = other?.score !== null && other?.score !== undefined ? Math.round(other.score) : null
      const row = Dom.el('button', { type: 'button', class: 'tm-score-scope-row' },
        Dom.el('span', {}, AXIS_LABELS[axis]),
        Dom.el('strong', { class: ScorePage.toneClass(oVal) }, oVal !== null ? String(oVal) : '—'))
      row.addEventListener('click', () => onSelect(axis))
      others.appendChild(row)
    }
    col.appendChild(others)

    return col
  }
}
