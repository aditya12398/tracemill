import { FailureEcho } from '../../../hooks/process/failure-echo'
import { WholePercents } from '../facts/whole-percents'
import { FactWords } from './words/fact-words'
import type { ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { ToolCalls } from '../facts/tool-calls'
import { FLOW_PAGE_WORDS, FLOW_STEP_ORDER, FLOW_WORDS, FlowText, type FlowStepId } from './words/flow-words'

export type FlowMode = 'main' | 'loops' | 'full'

export interface FlowStepSummary {
  id: string
  label: string
  count: number
  avgMs: number
  totalMs: number
  /** share of the agent's step time; null for You ask, which is your time, not the agent's */
  timeShare: number | null
  /** timeShare as a whole percent, rounded with the rest so all shown shares add to 100; null for You ask */
  sharePct: number | null
  level: 'low' | 'middle' | 'high'
  failed: number
  loops: number
  tokensOut: number
  events: ProcessEvent[]
  intents: string[]
  failedItems: Array<{ id: string; command: string; reason: string; session: string; time: string }>
  paths: Array<{ path: string; count: number }>
  findings: Array<{ id: string; kind: string; text: string }>
}

export interface FlowCallout {
  num: number
  title: string
  detail: string
  linkLabel: string
  href: string
  /** the same finding as a big number with its base in words (Work → Flow); unset for the calm one */
  finding?: {
    /** a fact template, or plain text; also and more are fact templates too */
    figure: string
    base: string
    also?: string
    note?: string
    /** how it is counted, for "How to read this" */
    more?: string
  }
}

export interface FlowStateSummaryItem {
  id: string
  label: string
  count: number
  helper: boolean
}

export interface FlowStateTransition {
  from: string
  to: string
  count: number
  share: number
  includesHelper: boolean
}

export interface WorkFlowData {
  /** every call, drawn or not (ToolCalls): the same total as the calls fact and the call dots */
  calls?: number
  /** commands and tools that are none of the steps (git add, builds): counted, not drawn */
  other?: number
  /** of those, the calls that failed (a type check, a blocked command) */
  otherFailed?: number
  /** the agent's step time: every step and the time between them, leaving out waiting for you (You ask). The base of every share here. */
  agentMs: number
  /** the part of agentMs outside the drawn steps: thinking and replies (model turns), calls that are not drawn, and other logged time
   *  (moving between stages, helper agents starting and reporting back, conversation resets); pct: the same as whole percents, adding up with the steps to 100 */
  restMs: { thinking: number; otherCalls: number; other: number; pct?: { total: number; thinking: number; otherCalls: number; other: number } }
  headline: string
  /** a fact template (see FactTemplate); plain text is a template with no figures */
  subtitle: string
  steps: FlowStepSummary[]
  edges: Array<{ from: string; to: string; count: number; back: boolean }>
  /** set only when a failed test run was followed by another run; sharePct is the time from the failure to the next runs, until one passes */
  loopBand: { label: string; sharePct: number; from: string; to: string; rounds: number } | null
  callouts: FlowCallout[]
  stateSummary: {
    states: FlowStateSummaryItem[]
    transitions: FlowStateTransition[]
    prunedCount: number
    minEdgeShare: number
  }
}

const STEP_INDEX = new Map<string, number>(FLOW_STEP_ORDER.map((id, i) => [id, i]))
const TEST_HEADS = new Set(['pytest', 'vitest', 'jest'])
const TEST_RUNNERS = new Set(['bun', 'npm', 'npx', 'python', 'python3'])
const TEST_SUBS = new Set(['test', 'pytest', 'vitest', 'jest'])
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'WebSearch', 'WebFetch'])
const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit'])
const READ_HEADS = new Set(['cat', 'ls', 'find', 'rg', 'grep', 'head', 'tail'])
const PLAN_STAGES = new Set(['plan', 'planning', 'requirements', 'visual scope', 'specs and lookup', 'backend design'])
const LOOP_BAND_STEPS = new Set<string>(['Edits code', 'Runs tests', 'Fixes'])
const MIN_EDGE_SHARE = 0.05
const MAX_INTENTS = 12
const MAX_PATHS = 5

export class WorkFlowModel {
  static build(events: ProcessEvent[], _config: ProcessConfig): WorkFlowData {
    const stateSummary = WorkFlowModel.buildStateSummary(events)
    if (events.length === 0) {
      return {
        headline: FLOW_WORDS.emptyHeadline,
        subtitle: FLOW_WORDS.emptySubtitle,
        steps: [],
        edges: [],
        loopBand: null,
        callouts: [],
        stateSummary,
        agentMs: 0,
        restMs: { thinking: 0, otherCalls: 0, other: 0 },
        calls: 0,
      }
    }

    const bySession = WorkFlowModel.groupBySession(events)
    const buckets = new Map<FlowStepId, ProcessEvent[]>()
    const edgeCounts = new Map<string, { from: string; to: string; count: number; back: boolean }>()
    const pathCounts = new Map<string, Map<string, number>>()
    const sessionOrder = new Map<string, number>()

    let nextSessionNum = 1
    let loopMs = 0
    let talkMs = 0
    let thinkMs = 0
    let otherCallMs = 0
    let otherMs = 0
    let other = 0
    let otherFailed = 0
    /** the test runs that followed a failed one */
    const loopRuns: string[] = []
    let failedThenEdited = 0
    for (const [sessionId, sessionEvents] of bySession) {
      if (!sessionOrder.has(sessionId)) sessionOrder.set(sessionId, nextSessionNum++)
      const seq: Array<{ step: FlowStepId; event: ProcessEvent }> = []
      let afterFailedTest = false
      // time since the failure that only counts once the tests are run again
      let pendingMs = 0

      for (const e of sessionEvents) {
        const step = WorkFlowModel.classify(e, afterFailedTest)
        const ms = Math.max(0, e.duration_ms)
        if (step === null) {
          // no step, but the time was spent
          if (ToolCalls.is(e)) {
            other += 1
            if (e.outcome.status === 'fail') otherFailed += 1
          }
          if (e.event_type === 'model_turn' || e.event_type === 'tool_call') {
            talkMs += ms
            if (e.event_type === 'model_turn') thinkMs += ms
            else otherCallMs += ms
            if (afterFailedTest) pendingMs += ms
          } else if (e.event_type !== 'user_prompt' && e.event_type !== 'decision') {
            // stage moves, helper agents, resets: logged time that is the agent's, not yours
            otherMs += ms
          }
          continue
        }
        if (step === 'Runs tests') {
          if (afterFailedTest) { loopMs += pendingMs + ms; loopRuns.push(e.id); pendingMs = 0 }
          else pendingMs = ms
        } else if (afterFailedTest) pendingMs += ms
        const last = seq[seq.length - 1]
        if (last?.step === 'Runs tests' && last.event.outcome.status === 'fail' && (step === 'Edits code' || step === 'Fixes')) failedThenEdited += 1
        if (step === 'Runs tests' && e.outcome.status === 'fail') afterFailedTest = true
        else if (step === 'Runs tests' && e.outcome.status === 'ok') afterFailedTest = false
        else if (step === 'Commits' || e.event_type === 'user_prompt') afterFailedTest = false

        seq.push({ step, event: e })
        const list = buckets.get(step)
        if (list) list.push(e)
        else buckets.set(step, [e])
      }

      for (let i = 0; i < seq.length; i++) {
        const cur = seq[i].step
        if (i > 0) {
          const prev = seq[i - 1].step
          if (prev !== cur) {
            const key = `${prev}\n${cur}`
            const back = (STEP_INDEX.get(cur) ?? 0) < (STEP_INDEX.get(prev) ?? 0)
            const existing = edgeCounts.get(key)
            if (existing) existing.count += 1
            else edgeCounts.set(key, { from: prev, to: cur, count: 1, back })
          }
        }
        const tri: string[] = []
        if (i > 0 && seq[i - 1].step !== cur) tri.push(seq[i - 1].step)
        tri.push(cur)
        if (i + 1 < seq.length && seq[i + 1].step !== cur) tri.push(seq[i + 1].step)
        if (tri.length >= 2) {
          const label = tri.join(' → ')
          const map = pathCounts.get(cur) ?? new Map<string, number>()
          map.set(label, (map.get(label) ?? 0) + 1)
          pathCounts.set(cur, map)
        }
      }
    }

    const edges = [...edgeCounts.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from))
    const totalMsAll = [...buckets.values()].reduce(
      (sum, evs) => sum + evs.reduce((s, e) => s + WorkFlowModel.stepMs(e), 0),
      talkMs + otherMs,
    )
    const askMs = (buckets.get('You ask') ?? []).reduce((s, e) => s + WorkFlowModel.stepMs(e), 0)
    const agentMs = totalMsAll - askMs

    const backFrom = new Map<string, number>()
    const backTo = new Map<string, number>()
    for (const edge of edges) {
      if (!WorkFlowModel.wentBack(edge)) continue
      backFrom.set(edge.from, (backFrom.get(edge.from) ?? 0) + edge.count)
      backTo.set(edge.to, (backTo.get(edge.to) ?? 0) + edge.count)
    }

    const steps: FlowStepSummary[] = []
    for (const id of FLOW_STEP_ORDER) {
      const evs = buckets.get(id)
      if (!evs || evs.length === 0) continue
      const totalMs = evs.reduce((s, e) => s + WorkFlowModel.stepMs(e), 0)
      const avgMs = evs.length > 0 ? totalMs / evs.length : 0
      const timeShare = id === 'You ask' ? null : agentMs > 0 ? totalMs / agentMs : 0
      const failedEvs = evs.filter((e) => e.outcome.status === 'fail' || e.event_type === 'friction')
      const failed = failedEvs.length
      const loops = backFrom.get(id) ?? 0
      const level = WorkFlowModel.levelFor(timeShare ?? 0, failed)
      const tokensOut = evs.reduce((s, e) => s + Math.max(0, e.tokens?.output ?? 0), 0)

      const intentSet = new Set<string>()
      for (const e of evs) {
        if (e.intent && intentSet.size < MAX_INTENTS) intentSet.add(e.intent)
      }

      const failedItems = failedEvs.map((e) => ({
        id: e.id,
        command: WorkFlowModel.commandLabel(e),
        reason: WorkFlowModel.reasonLabel(e),
        session: `S${sessionOrder.get(e.session_id) ?? 1}`,
        time: WorkFlowModel.utcTime(e.ts),
      }))

      const paths = [...(pathCounts.get(id)?.entries() ?? [])]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, MAX_PATHS)
        .map(([path, count]) => ({ path, count }))

      const findings: Array<{ id: string; kind: string; text: string }> = []
      if (loops > 0) {
        findings.push({
          id: `${id}:loop`,
          kind: 'loop',
          text: `Went back to an earlier step ${loops} ${loops === 1 ? 'time' : 'times'}.`,
        })
      }
      if (failed > 0) {
        findings.push({
          id: `${id}:fail`,
          kind: 'failure',
          text: `${failed} of ${evs.length} events failed or hit friction.`,
        })
      }
      if ((backTo.get(id) ?? 0) > 0) {
        const reenters = backTo.get(id) ?? 0
        findings.push({
          id: `${id}:reenter`,
          kind: 'rework',
          text: `Re-entered from a later step ${reenters} ${reenters === 1 ? 'time' : 'times'}.`,
        })
      }

      steps.push({
        id,
        label: id,
        count: evs.length,
        avgMs,
        totalMs,
        timeShare,
        sharePct: null,
        level,
        failed,
        loops,
        tokensOut,
        events: evs,
        intents: [...intentSet],
        failedItems,
        paths,
        findings,
      })
    }

    const backEdges = edges.filter(WorkFlowModel.wentBack)

    let loopBand: WorkFlowData['loopBand'] = null
    if (loopRuns.length > 0) {
      const bandSteps = steps.filter((s) => LOOP_BAND_STEPS.has(s.id))
      const sharePct = agentMs > 0 ? Math.round((loopMs / agentMs) * 100) : 0
      const firstId = bandSteps[0]?.id ?? 'Edits code'
      const lastId = bandSteps[bandSteps.length - 1]?.id ?? 'Fixes'
      loopBand = {
        label: FLOW_WORDS.loopBandLabel,
        sharePct,
        from: firstId,
        to: lastId,
        rounds: loopRuns.length,
      }
    }

    const callouts = WorkFlowModel.buildCallouts(steps, edges, loopBand, loopRuns, failedThenEdited)
    // one rounding for every shown share: the steps and the rest add up to exactly 100
    const agentSteps = steps.filter((x) => x.timeShare !== null)
    const pcts = WholePercents.of([...agentSteps.map((x) => x.totalMs), thinkMs, otherCallMs, otherMs])
    agentSteps.forEach((x, i) => { x.sharePct = pcts[i]! })
    const [pThink, pCalls, pOther] = pcts.slice(agentSteps.length)
    const restPct = { total: pThink! + pCalls! + pOther!, thinking: pThink!, otherCalls: pCalls!, other: pOther! }
    const hasLoops = backEdges.length > 0
    const dominant = steps.filter((s) => s.timeShare !== null).sort((a, b) => b.totalMs - a.totalMs)[0]
    const testsStep = steps.find((s) => s.id === 'Runs tests')
    const headline = !hasLoops
      ? FLOW_WORDS.noLoopsHeadline
      : FlowText.loopHeadline(loopBand?.sharePct ?? null)
    // the tests subtitle is a fact template: its figure comes from the report facts
    const subtitle = !hasLoops
      ? FLOW_WORDS.noLoopsSubtitle
      : loopBand !== null && testsStep && (testsStep.timeShare ?? 0) > 0
        ? FactWords.testsSubtitle(loopBand?.rounds ?? 0)
        : FlowText.loopSubtitle(dominant?.label ?? 'Working', Math.round((dominant?.timeShare ?? 0) * 100), loopBand?.rounds ?? 0)

    return {
      other,
      otherFailed,
      calls: events.filter((e) => ToolCalls.is(e)).length,
      agentMs,
      restMs: { thinking: thinkMs, otherCalls: otherCallMs, other: otherMs, pct: restPct },
      headline,
      subtitle,
      steps,
      edges,
      loopBand,
      callouts,
      stateSummary,
    }
  }

  private static buildCallouts(
    steps: FlowStepSummary[],
    edges: Array<{ from: string; to: string; count: number; back: boolean }>,
    loopBand: WorkFlowData['loopBand'],
    loopRuns: string[],
    failedThenEdited: number,
  ): FlowCallout[] {
    const out: FlowCallout[] = []
    const testsStep = steps.find((s) => s.id === 'Runs tests')
    const editBack = edges
      .filter((e) => e.back && e.from === 'Runs tests' && (e.to === 'Edits code' || e.to === 'Fixes'))
      .reduce((sum, e) => sum + e.count, 0)
    const afterCommit = edges
      .filter((e) => e.back && e.from === 'Commits' && e.to === 'Reads code')
      .reduce((sum, e) => sum + e.count, 0)

    if (loopBand !== null) {
      out.push({
        num: out.length + 1,
        title: FactWords.loopCalloutTitle(loopBand.sharePct >= 50),
        detail: FactWords.loopCalloutDetail(loopBand.rounds),
        linkLabel: FLOW_WORDS.loopCalloutLink,
        // the runs this callout counts, not the tasks of the "Repeated failing step" finding
        href: `#work/tasks?filter=loop&ids=${encodeURIComponent(loopRuns.join(','))}`,
        finding: {
          figure: '{time.loopShare}',
          base: FLOW_PAGE_WORDS.loopBase,
          also: (testsStep?.timeShare ?? 0) > 0 ? FLOW_PAGE_WORDS.testsAlone : undefined,
          note: FlowText.loopRounds(loopBand.rounds),
          more: FactWords.loopCalloutDetail(loopBand.rounds),
        },
      })
    }

    if (testsStep && testsStep.failed > 0) {
      const failIds = testsStep.failedItems.map((f) => f.id).join(',')
      out.push({
        num: out.length + 1,
        title: FlowText.failCalloutTitle(testsStep.failed, testsStep.count, failedThenEdited),
        detail: FlowText.failCalloutDetail(editBack),
        linkLabel: FlowText.failCalloutLink(testsStep.failed),
        href: failIds
          ? `#work/tasks?filter=failed&ids=${encodeURIComponent(failIds)}`
          : '#work/tasks?filter=failed',
        finding: {
          figure: '{tests.failedPct}',
          base: FLOW_PAGE_WORDS.failBase,
          also: FLOW_PAGE_WORDS.failRuns,
          note: testsStep.failed > 1 && failedThenEdited * 2 >= testsStep.failed ? FLOW_PAGE_WORDS.failThenEdit : undefined,
          more: FlowText.failCalloutDetail(editBack),
        },
      })
    }

    if (afterCommit > 0) {
      out.push({
        num: out.length + 1,
        title: FlowText.afterCommitTitle(afterCommit),
        detail: FlowText.afterCommitDetail(afterCommit),
        linkLabel: FlowText.afterCommitLink(afterCommit),
        href: '#work/tasks?filter=after-commit',
        finding: { figure: String(afterCommit), base: FlowText.afterCommitBase(afterCommit), note: FlowText.afterCommitDetail(afterCommit) },
      })
    }

    if (out.length === 0) {
      out.push({
        num: 1,
        title: FLOW_WORDS.calmCalloutTitle,
        detail: FLOW_WORDS.calmCalloutDetail,
        linkLabel: FLOW_WORDS.calmCalloutLink,
        href: '#work/tasks',
      })
    }

    return out
  }

  private static buildStateSummary(events: ProcessEvent[]): WorkFlowData['stateSummary'] {
    if (events.length === 0) {
      return { states: [], transitions: [], prunedCount: 0, minEdgeShare: MIN_EDGE_SHARE }
    }

    const bySession = WorkFlowModel.groupBySession(events)
    const stateMap = new Map<string, FlowStateSummaryItem>()
    const edgeMap = new Map<string, { from: string; to: string; count: number; includesHelper: boolean }>()
    let totalTransitions = 0

    for (const sessionEvents of bySession.values()) {
      let prevId: string | null = null
      let prevHelper = false
      for (const e of sessionEvents) {
        if (e.event_type === 'session_start' || e.event_type === 'session_end') continue
        const helper = e.actor.kind === 'agent' || e.event_type === 'agent_spawn' || e.event_type === 'agent_return'
        const rawLabel = e.raw_tool || e.command_head || e.event_type
        const stage = e.stage || 'general'
        const id = `${stage}:${rawLabel}${helper ? ':helper' : ''}`
        const existingState = stateMap.get(id)
        if (existingState) existingState.count += 1
        else stateMap.set(id, { id, label: `${stage} · ${rawLabel}`, count: 1, helper })

        if (prevId !== null && prevId !== id) {
          const key = `${prevId}\n${id}`
          const existingEdge = edgeMap.get(key)
          if (existingEdge) {
            existingEdge.count += 1
            existingEdge.includesHelper = existingEdge.includesHelper || helper || prevHelper
          } else {
            edgeMap.set(key, { from: prevId, to: id, count: 1, includesHelper: helper || prevHelper })
          }
          totalTransitions += 1
        }
        prevId = id
        prevHelper = helper
      }
    }

    const states = [...stateMap.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    const allEdges = [...edgeMap.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from))
    const kept: FlowStateTransition[] = []
    let prunedCount = 0
    for (const edge of allEdges) {
      const share = totalTransitions > 0 ? edge.count / totalTransitions : 0
      if (share >= MIN_EDGE_SHARE) {
        kept.push({ ...edge, share })
      } else {
        prunedCount += 1
      }
    }

    return {
      states,
      transitions: kept,
      prunedCount,
      minEdgeShare: MIN_EDGE_SHARE,
    }
  }

  private static groupBySession(events: ProcessEvent[]): Map<string, ProcessEvent[]> {
    const map = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const list = map.get(e.session_id)
      if (list) list.push(e)
      else map.set(e.session_id, [e])
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))
    }
    return map
  }

  /** your next request starts new work; that is not the agent going back */
  /** a step's own time; a question's duration is the wait for your answer, which is your time, so it counts 0 here (Cost shows it as waiting) */
  private static stepMs(e: ProcessEvent): number {
    return e.event_type === 'decision' ? 0 : Math.max(0, e.duration_ms)
  }

  static wentBack(e: { to: string; back: boolean }): boolean {
    return e.back && e.to !== 'You ask'
  }

  private static classify(e: ProcessEvent, afterFailedTest: boolean): FlowStepId | null {
    if (e.event_type === 'session_start' || e.event_type === 'session_end' || e.event_type === 'stage_move') {
      return null
    }
    if (e.event_type === 'agent_spawn' || e.event_type === 'agent_return') {
      return null
    }
    if (e.event_type === 'user_prompt') return 'You ask'
    if (e.event_type === 'commit') return 'Commits'

    // the failed call itself is already in its own step; a retry mark says something about a call, it is none
    if (FailureEcho.is(e) || e.friction_kind === 'retry') return null

    const stage = e.stage.toLowerCase()
    if (e.raw_tool === 'Bash' && e.command_head === 'git' && e.command_sub === 'commit') {
      return 'Commits'
    }
    if (
      e.test_report !== undefined ||
      (e.raw_tool === 'Bash' &&
        (TEST_HEADS.has(e.command_head) ||
          (TEST_RUNNERS.has(e.command_head) && TEST_SUBS.has(e.command_sub))))
    ) {
      return 'Runs tests'
    }
    if (e.event_type === 'decision') return 'Plans'
    if (e.event_type === 'model_turn') {
      if (PLAN_STAGES.has(stage) || stage === '') return 'Plans'
      // words without a tool call are no step of the work
      return null
    }
    // a blocked or refused call is no edit, so no fix: it is counted as a call that is not drawn
    if (e.event_type === 'friction') return null
    if (EDIT_TOOLS.has(e.raw_tool)) {
      return afterFailedTest ? 'Fixes' : 'Edits code'
    }
    if (READ_TOOLS.has(e.raw_tool) || (e.raw_tool === 'Bash' && READ_HEADS.has(e.command_head))) {
      return 'Reads code'
    }
    // git add, a build, a tool we do not know: a step was taken, but not one of these
    return null
  }

  /** red on every page: the step failed, went back, or takes a large share of the agent's step time */
  /** a step with no forward line from the step before it: the step it most often follows (Overview and Work both say this) */
  static usuallyAfter(data: Pick<WorkFlowData, 'steps' | 'edges'>): Map<string, string> {
    const after = new Map<string, string>()
    data.steps.forEach((st, i) => {
      if (i === 0) return
      const prev = data.steps[i - 1]!.id
      if (data.edges.some((e) => !e.back && e.from === prev && e.to === st.id)) return
      const best = data.edges.filter((e) => !e.back && e.to === st.id).sort((a, b) => b.count - a.count)[0]
      if (best) after.set(st.id, best.from)
    })
    return after
  }

  static isProblem(step: Pick<FlowStepSummary, 'failed' | 'loops' | 'level'>): boolean {
    return step.failed > 0 || step.loops > 0 || step.level === 'high'
  }

  private static levelFor(timeShare: number, failed: number): 'low' | 'middle' | 'high' {
    if (timeShare >= 0.3 || (failed > 0 && timeShare >= 0.2)) return 'high'
    if (timeShare >= 0.12) return 'middle'
    return 'low'
  }

  private static commandLabel(e: ProcessEvent): string {
    if (e.command_head) {
      return e.command_sub ? `${e.command_head} ${e.command_sub}` : e.command_head
    }
    if (e.raw_tool) return e.raw_tool
    return e.event_type
  }

  private static reasonLabel(e: ProcessEvent): string {
    if (e.intent) return e.intent
    if (e.hook_decision?.reason) return e.hook_decision.reason
    const known = FailureEcho.reason(e.error_kind)
    if (known !== null) return known
    if (e.friction_kind) return e.friction_kind.replace(/_/g, ' ')
    return 'failed'
  }

  private static utcTime(ts: number): string {
    if (!Number.isFinite(ts)) return '00:00'
    return new Date(ts).toISOString().slice(11, 16)
  }
}
