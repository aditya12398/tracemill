import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import type { ProcessEvent } from '../../../hooks/process/event'
import { AXIS_IDS, AXIS_LABELS, type AxisId } from '../../score/axis-id'
import { Format } from '../../viewer/client/format'
import type { FailureModeSummary, ReportData } from '../report-data'
import { ReportRouter } from './report-router'
import { OverviewWords } from './words/overview-words'
import { SCORE_WORDS } from './words/score-words'

export interface UsualBaseline {
  score?: number | null
  corrections?: number | null
  failPct?: number | null
  tokens?: number | null
  axes?: Partial<Record<AxisId, number | null>>
}

export interface OverviewKpi {
  id: string
  value: string
  label: string
  trend: string
  tone: 'good' | 'bad' | 'neutral'
  href: string
}

export interface OverviewViewData {
  headline: string
  meta: string
  kpis: OverviewKpi[]
  needsAttention: Array<{ id: string; title: string; detail: string; stat: string; href: string }>
  totalFindings: number
  timeByStage: Array<{ stage: string; ms: number; share: number }>
  whatToDoNext: Array<{ id: string; title: string; summary: string; href: string }>
  taskPaths: Array<{ path: string; count: number; href: string }>
  radar: Array<{ axis: AxisId; label: string; value: number | null; usual: number | null; definition: string }>
}

const TOP_ATTENTION = 6
const TOP_NEXT = 5
const TOP_PATHS = 5

/** View-model builder for the Overview landing page. Pure computation, no DOM or network access. */
export class OverviewModel {
  static build(data: ReportData, events: ProcessEvent[], usualBaseline?: UsualBaseline): OverviewViewData {
    const sorted = [...events].sort((a, b) => a.ts - b.ts)
    const sessions = new Set(sorted.map((e) => e.session_id)).size
    const tasks = new Set(sorted.map((e) => TaskTags.key(e))).size
    const corrections = sorted.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction').length
    const toolCalls = sorted.filter((e) => e.event_type === 'tool_call')
    const failedCalls = toolCalls.filter((e) => e.outcome?.status === 'fail').length
    const failPct = toolCalls.length > 0 ? Math.round((failedCalls / toolCalls.length) * 100) : 0
    const tokens = sorted.reduce((sum, e) => sum + (e.tokens?.output ?? 0), 0)

    const rankedModes = [...data.failureModes].sort((a, b) => b.lostMs - a.lostMs || b.count - a.count)
    const topIssue = rankedModes[0] ? OverviewWords.modeName(rankedModes[0].id, rankedModes[0].name) : null

    const scoreVal = data.score && data.score.composite !== null ? Math.round(data.score.composite) : null
    const usualScore = usualBaseline?.score !== undefined ? usualBaseline.score : data.usualScore
    const scoreDelta = scoreVal !== null && usualScore !== null && usualScore !== undefined
      ? scoreVal - Math.round(usualScore)
      : null

    const headline = scoreVal === null
      ? OverviewWords.NO_SCORE
      : OverviewWords.headline(scoreVal, scoreDelta, topIssue)

    const meta = [data.caseName, data.periodLabel, OverviewWords.tasksCount(tasks, sessions)]
      .filter(Boolean)
      .join(' · ')

    const scoreTrend = OverviewWords.scoreTrend(scoreDelta)
    const corrDelta = usualBaseline?.corrections !== null && usualBaseline?.corrections !== undefined
      ? corrections - Math.round(usualBaseline.corrections)
      : null
    const corrTrend = OverviewWords.correctionsTrend(corrDelta)
    const failDelta = usualBaseline?.failPct !== null && usualBaseline?.failPct !== undefined
      ? failPct - Math.round(usualBaseline.failPct)
      : null
    const failTrend = OverviewWords.failRateTrend(failDelta)
    const tokenTrend = OverviewWords.tokensTrend(tokens, usualBaseline?.tokens)

    const kpis: OverviewKpi[] = [
      {
        id: 'score',
        value: scoreVal === null ? '—' : String(scoreVal),
        label: 'harness score',
        trend: scoreTrend.trend,
        tone: scoreTrend.tone,
        href: ReportRouter.link('score'),
      },
      {
        id: 'tasks',
        value: Format.count(tasks),
        label: 'tasks finished',
        trend: OverviewWords.sessionsTrend(sessions),
        tone: 'neutral',
        href: ReportRouter.link('work', 'tasks'),
      },
      {
        id: 'corrections',
        value: Format.count(corrections),
        label: 'corrections',
        trend: corrTrend.trend,
        tone: corrTrend.tone,
        href: ReportRouter.link('work', 'tasks', undefined, { filter: 'correction' }),
      },
      {
        id: 'failed',
        value: `${failPct}%`,
        label: 'steps failed',
        trend: failTrend.trend,
        tone: failTrend.tone,
        href: ReportRouter.link('problems', 'findings', undefined, { kind: 'friction' }),
      },
      {
        id: 'tokens',
        value: Format.count(tokens),
        label: 'tokens used',
        trend: tokenTrend.trend,
        tone: tokenTrend.tone,
        href: ReportRouter.link('compare', 'cost'),
      },
    ]

    const needsAttention = rankedModes.slice(0, TOP_ATTENTION).map((m) => ({
      id: m.id,
      title: OverviewWords.modeName(m.id, m.name),
      detail: m.summary,
      stat: OverviewModel.formatModeStat(m, tokens),
      href: ReportRouter.link('problems', 'causes', m.id),
    }))

    const totalFindings = data.failures.total > 0
      ? data.failures.total
      : data.failureModes.reduce((sum, m) => sum + m.count, 0)

    const timeByStage = OverviewModel.computeTimeByStage(sorted, data)
    const whatToDoNext = OverviewModel.computeWhatToDoNext(rankedModes)
    const taskPaths = OverviewModel.computeTaskPaths(sorted)

    const radar = AXIS_IDS.map((axis) => {
      const found = data.score?.axes.find((a) => a.axis === axis)
      return {
        axis,
        label: AXIS_LABELS[axis],
        value: found && found.score !== null ? found.score : null,
        usual: usualBaseline?.axes?.[axis] ?? null,
        definition: SCORE_WORDS.axisSummary(axis),
      }
    })

    return { headline, meta, kpis, needsAttention, totalFindings, timeByStage, whatToDoNext, taskPaths, radar }
  }

  private static formatModeStat(mode: FailureModeSummary, totalTokens: number): string {
    if (mode.id === 'cost' && mode.tokens > 0) {
      const steps = `${mode.count} ${mode.count === 1 ? 'step' : 'steps'}`
      const pct = totalTokens > 0 ? ` · ${Math.round((mode.tokens / totalTokens) * 100)}% of tokens` : ''
      return `${Format.count(mode.tokens)} tokens · ${steps}${pct}`
    }
    const times = `${mode.count} ${mode.count === 1 ? 'time' : 'times'}`
    const lost = mode.lostMs > 0 ? ` · ${Format.duration(mode.lostMs)} lost` : ''
    return `${times}${lost}`
  }

  private static computeTimeByStage(
    sorted: ProcessEvent[],
    data: ReportData,
  ): Array<{ stage: string; ms: number; share: number }> {
    const idleMs = data.config.thresholds.idleMs
    const lastTs = new Map<string, number>()
    const sums = new Map<string, number>()
    for (const e of sorted) {
      const prev = lastTs.get(e.session_id)
      lastTs.set(e.session_id, e.ts)
      if (prev === undefined) continue
      const gap = e.ts - prev
      if (gap <= 0 || gap > idleMs) continue
      const stage = e.stage || 'No stage'
      sums.set(stage, (sums.get(stage) ?? 0) + gap)
    }
    const totalMs = [...sums.values()].reduce((acc, ms) => acc + ms, 0)
    if (totalMs <= 0) return []
    const order = data.config.stageOrder
    const rank = (stage: string): number => (order.includes(stage) ? order.indexOf(stage) : order.length)
    return [...sums.entries()]
      .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
      .map(([stage, ms]) => ({ stage, ms, share: (ms / totalMs) * 100 }))
  }

  private static computeWhatToDoNext(
    modes: FailureModeSummary[],
  ): Array<{ id: string; title: string; summary: string; href: string }> {
    const seen = new Set<string>()
    const out: Array<{ id: string; title: string; summary: string; href: string }> = []
    for (const mode of modes) {
      const options = [...mode.fixOptions]
        .filter((f) => !f.planned)
        .sort((a, b) => a.rank - b.rank)
      for (const opt of options) {
        if (seen.has(opt.id)) continue
        seen.add(opt.id)
        out.push({
          id: opt.id,
          title: opt.title,
          summary: opt.summary,
          href: ReportRouter.link('problems', 'causes'),
        })
        if (out.length >= TOP_NEXT) return out
      }
    }
    return out
  }

  private static computeTaskPaths(
    sorted: ProcessEvent[],
  ): Array<{ path: string; count: number; href: string }> {
    const seqs = new Map<string, string[]>()
    for (const e of sorted) {
      const key = TaskTags.key(e)
      const stage = e.stage || 'No stage'
      const arr = seqs.get(key) ?? []
      if (arr[arr.length - 1] !== stage) arr.push(stage)
      seqs.set(key, arr)
    }
    const counts = new Map<string, number>()
    for (const stages of seqs.values()) {
      if (stages.length === 0) continue
      const path = stages.join(' → ')
      counts.set(path, (counts.get(path) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, TOP_PATHS)
      .map(([path, count]) => ({ path, count, href: ReportRouter.link('work', 'paths') }))
  }
}
