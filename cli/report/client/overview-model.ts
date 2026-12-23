import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { Conformance } from '../../../hooks/process/conformance/conformance'
import type { ProcessEvent } from '../../../hooks/process/event'
import { AXIS_IDS, AXIS_LABELS, type AxisId } from '../../score/axis-id'
import { Format } from '../../viewer/client/format'
import type { FailureModeSummary, ReportData } from '../report-data'
import { FactTemplate } from '../facts/fact-template'
import { FactsView } from './facts-view'
import { ReportRouter } from './report-router'
import { FactWords } from './words/fact-words'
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
  needsAttention: Array<{ id: string; title: string; detail: string; stat: string; href: string; example: string | null; fix: string | null; saves: string }>
  totalFindings: number
  timeByStage: Array<{ stage: string; ms: number; share: number }>
  whatToDoNext: Array<{ id: string; title: string; summary: string; href: string }>
  taskPaths: Array<{ path: string; count: number; href: string }>
  radar: Array<{ axis: AxisId; label: string; value: number | null; usual: number | null; definition: string }>
}

const RULE_ROW_MIN = 3
/** the rule row's place: after the two costliest patterns, so it is among the three Overview shows */
const RULE_ROW_AT = 2
const TOP_ATTENTION = 6
const TOP_NEXT = 5
const TOP_PATHS = 5

/** View-model builder for the Overview landing page. Pure computation, no DOM or network access. */
export class OverviewModel {
  static build(data: ReportData, events: ProcessEvent[], usualBaseline?: UsualBaseline): OverviewViewData {
    const sorted = [...events].sort((a, b) => a.ts - b.ts)
    // counts come from the report facts, so this page and every other say the same number
    const facts = FactsView.of({ data, events })
    const sessions = facts.get('sessions.all')!.value ?? 0
    const tasks = facts.get('tasks.all')!.value ?? 0
    const corrections = sorted.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction').length
    const failPct = facts.get('calls.failedPct')!.value ?? 0
    const tokens = facts.get('tokens.output')!.value ?? 0

    const rankedModes = [...data.failureModes].sort((a, b) => b.lostMs - a.lostMs || b.count - a.count)
    const topIssue = rankedModes[0] ? OverviewWords.modeName(rankedModes[0].id, rankedModes[0].name) : null

    const scoreVal = data.score && data.score.composite !== null ? Math.round(data.score.composite) : null
    const usualScore = usualBaseline?.score !== undefined ? usualBaseline.score : data.usualScore
    const scoreDelta = scoreVal !== null && usualScore !== null && usualScore !== undefined
      ? scoreVal - Math.round(usualScore)
      : null

    const headline = scoreVal === null
      ? (data.health?.dbUnreadable ? OverviewWords.NOT_READ : OverviewWords.NO_SCORE)
      : OverviewWords.headline(scoreVal, scoreDelta, topIssue)

    // the failed share and token count ride on the meta line; each is left out when not recorded, never shown as 0
    const meta = [data.caseName, data.periodLabel, FactTemplate.plain(FactWords.overviewMeta(facts), facts)]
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

    // each row's example is a step no earlier row shows, when there is one
    const usedSteps = new Set<string>()
    const modeRows = rankedModes.slice(0, TOP_ATTENTION).map((m) => ({
      id: m.id,
      title: OverviewWords.modeName(m.id, m.name),
      detail: m.summary,
      stat: OverviewModel.formatModeStat(m, tokens),
      href: ReportRouter.link('problems', 'causes', m.id),
      // one real step it happened on, and the first fix that can be installed today
      example: OverviewModel.exampleOnce(m, usedSteps, events),
      fix: OverviewModel.firstFix(m),
      saves: m.savableMs !== undefined
        ? OverviewWords.retrySaves(m.savableMs > 0 ? Format.duration(m.savableMs) : null)
        : OverviewWords.saves(m.lostMs > 0 ? Format.duration(m.lostMs) : null, m.tokens > 0 ? Format.count(m.tokens) : null),
    }))

    // the clearest rule break (a built-in rule broken in RULE_ROW_MIN tasks or more) takes the third shown row: it is the easiest thing to act on
    const ruleRow = OverviewModel.ruleRow(events, data)
    const needsAttention = ruleRow === null ? modeRows : [...modeRows.slice(0, RULE_ROW_AT), ruleRow, ...modeRows.slice(RULE_ROW_AT)].slice(0, TOP_ATTENTION)

    const totalFindings = facts.get('findings.total')!.value ?? 0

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

  /** one real tool step it happened on, as "09:01 Bash pytest · failed"; null when the samples are only internal records */
  /** `used`: steps earlier rows already show; a row prefers another step, and says so when it has none */
  static example(mode: FailureModeSummary, used: ReadonlySet<string> = new Set(), events: readonly ProcessEvent[] = []): string | null {
    return OverviewModel.pick(mode, used, events)?.text ?? null
  }

  /** the step a row shows and its words; null when the samples are only internal records */
  private static pick(mode: FailureModeSummary, used: ReadonlySet<string>, events: readonly ProcessEvent[] = []): { id: string; text: string } | null {
    const fresh = mode.sampleEvents.filter((s) => !used.has(s.id))
    const pool = fresh.length > 0 ? fresh : mode.sampleEvents
    const shared = fresh.length === 0 && mode.sampleEvents.length > 0 ? ' · also counted under another pattern above' : ''
    // redone work is a return to a stage: the stage move is the example
    if (mode.id === 'rework') {
      const back = pool.find((s) => s.tool === 'stage_move')
      if (back) return { id: back.id, text: `${back.time} went back to ${back.target} and did that stage again${shared}` }
    }
    const internal = new Set(['model_turn', 'stage_move', 'user_turn', 'compaction', 'handoff'])
    const e = pool.find((s) => s.tool && !internal.has(s.tool) && s.outcome === 'fail')
      ?? pool.find((s) => s.tool && !internal.has(s.tool))
    return e ? { id: e.id, text: OverviewModel.exampleText(mode, e, events) + shared } : null
  }

  private static exampleText(mode: FailureModeSummary, e: FailureModeSummary['sampleEvents'][number], events: readonly ProcessEvent[] = []): string {
    // wrong file or lost context is trouble right after the conversation was reset (or a helper agent reported back):
    // the example names that reset, when it was, and how many calls later the trouble came, when the events are on hand
    if (mode.id === 'wrong_file') return `${[e.time, e.tool, e.target].filter((x) => x).join(' ')} ${e.outcome === 'fail' ? 'failed' : 'again'}, ${OverviewModel.afterReset(e.id, events)}`
    // for a cost problem the step's own result is beside the point: it cost a lot either way
    const outcome = mode.id === 'cost' ? '' : e.outcome === 'fail' ? 'failed' : e.outcome === 'ok' ? 'passed' : ''
    return [e.time, e.tool, e.target].filter((x) => x).join(' ') + (outcome ? ` · ${outcome}` : '')
  }

  /** the built-in rule broken in the most tasks, when that is RULE_ROW_MIN or more; its fix is a CLAUDE.md line */
  private static ruleRow(events: ProcessEvent[], data: ReportData): OverviewViewData['needsAttention'][number] | null {
    if (events.length === 0) return null
    const top = Conformance.of(events, data.config)
      .filter((r) => r.builtIn && r.broken.length >= RULE_ROW_MIN && OverviewWords.RULE_FIX[r.id] !== undefined)
      .sort((a, b) => b.broken.length - a.broken.length)[0]
    if (top === undefined) return null
    const first = top.broken[0]!
    return {
      id: `rule:${top.id}`,
      title: top.name,
      detail: first.why,
      stat: `broken in ${top.broken.length} of ${top.applies} tasks`,
      // stopping after two failures prevents repeated failing steps: that page has the line to copy
      href: top.id === 'stop-after-two-failures' ? ReportRouter.link('problems', 'causes', 'loop') : ReportRouter.link('problems', 'rules'),
      example: `${Format.dayTime(first.ts)} “${first.prompt}”: ${first.why}`,
      fix: OverviewWords.RULE_FIX[top.id]!,
      // a rule break is not timed or priced on its own
      saves: OverviewWords.saves(null, null),
    }
  }

  /** "3 calls after the conversation was compacted at 09:02", from the last reset before the step in its session */
  private static afterReset(stepId: string, events: readonly ProcessEvent[]): string {
    const at = events.findIndex((ev) => ev.id === stepId)
    if (at < 0) return 'soon after the conversation was reset'
    const step = events[at]!
    for (let i = at - 1; i >= 0; i--) {
      const ev = events[i]!
      if (ev.session_id !== step.session_id) continue
      const what = ev.event_type === 'agent_return' ? 'a helper agent reported back'
        : ev.event_type === 'context_loss' ? (ev.context_loss_kind === 'compaction' ? 'the conversation was compacted' : 'the conversation was reset') : null
      if (what === null) continue
      const calls = events.slice(i + 1, at + 1).filter((x) => x.session_id === step.session_id && x.event_type === 'tool_call').length
      return `${calls} ${calls === 1 ? 'call' : 'calls'} after ${what} at ${Format.dayTime(ev.ts).split(' ').pop()}`
    }
    return 'soon after the conversation was reset'
  }

  /** the example for a row, marking its step as used by this row */
  private static exampleOnce(mode: FailureModeSummary, used: Set<string>, events: readonly ProcessEvent[] = []): string | null {
    const picked = OverviewModel.pick(mode, used, events)
    if (picked) used.add(picked.id)
    return picked?.text ?? null
  }

  /** Causes' order: a hook or tool, then a CLAUDE.md line, then a guard (a guard that ships only warns, so it is never offered first) */
  private static kindOrder(kind: string): number {
    return kind === 'hook' || kind === 'tool' ? 0 : kind === 'claude_md' ? 1 : 2
  }

  /** the first fix that can be installed today, a ready-made hook or tool before a line of text; short words, no long path */
  static firstFix(mode: FailureModeSummary): string | null {
    const ready = (mode.fixOptions ?? []).filter((f) => !f.planned)
    const f = [...ready].sort((a, b) => OverviewModel.kindOrder(a.kind) - OverviewModel.kindOrder(b.kind) || a.rank - b.rank)[0]
    if (!f) return null
    if (f.kind === 'claude_md') return `add a line to ${f.target.split('/').pop() || 'CLAUDE.md'}`
    return f.title.charAt(0).toLowerCase() + f.title.slice(1)
  }

  private static formatModeStat(mode: FailureModeSummary, totalTokens: number): string {
    if (mode.id === 'cost' && mode.tokens > 0) {
      const steps = `${mode.count} ${mode.count === 1 ? 'step' : 'steps'}`
      const pct = totalTokens > 0 ? ` · ${Math.round((mode.tokens / totalTokens) * 100)}% of tokens` : ''
      return `${Format.count(mode.tokens)} tokens · ${steps}${pct}`
    }
    // steps, the unit the findings count and Causes use, so the rows add up to the link below them
    const steps = `${mode.count} ${mode.count === 1 ? 'step' : 'steps'}`
    const lost = mode.lostMs > 0 ? ` · ${Format.duration(mode.lostMs)} lost` : ''
    return `${steps}${lost}`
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
        .sort((a, b) => OverviewModel.kindOrder(a.kind) - OverviewModel.kindOrder(b.kind) || a.rank - b.rank)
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
