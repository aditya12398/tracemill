import { FlagsView } from './flags-view'
import type { ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import type { Flag, FlagKind } from '../../../hooks/process/analysis/flags'
import { TaskEndings, type Ending } from '../../../hooks/process/analysis/task-endings'
import { ProposalMaker, type Proposal } from '../../../hooks/process/analysis/proposals'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import type { ProcessEvent } from '../../../hooks/process/event'

/** worst first: work done twice, then work going round, then the rest */
const RANK: FlagKind[] = ['rework', 'loop', 'handoff_gap', 'drift', 'high_cost', 'deviation', 'context_break']
const TOP_STEPS = 10

export interface StageTime { stage: string; ms: number; events: number; failed: number }
/** one finding, or several that read the same */
export interface Finding { flag: Flag; times: number; evidence: string[] }
export interface Said { event: ProcessEvent; number: number }
export interface TaskLine { key: string; session: string; ts: number; prompt: string; events: number; failed: number; tags: string[]; number: number }

/** The numbers and lists behind the Overview tab and the written report. */
export class ReportSummary {
  sessions = 0
  tasks = 0
  prompts = 0
  activeMs = 0
  awayMs = 0
  outputTokens = 0
  toolCalls = 0
  failed = 0
  commits = 0
  agentRuns = 0
  loops = 0
  stages: StageTime[] = []
  findings: Finding[] = []
  corrections: Said[] = []
  failures: Said[] = []
  taskLines: TaskLine[] = []
  nextSteps: { from: string; to: string; count: number }[] = []
  /** each session's stages in the order it went through them */
  journeys: { session: string; ts: number; stages: string[] }[] = []
  proposals: Proposal[] = []
  /** how many tasks ended each way, judged on the whole task whatever the filter keeps of it */
  ended: Record<Ending, number> = { corrected: 0, failing: 0, committed: 0, passed: 0, none: 0 }

  static of(data: ViewerData): ReportSummary {
    const s = new ReportSummary()
    // time is measured along the whole log, so that a filter does not stretch a step over what it left out
    const log = [...(data.log ?? data.events)].sort((a, b) => a.ts - b.ts)
    const kept = new Set(data.events.map((e) => e.id))
    const events = log.filter((e) => kept.has(e.id))
    const gaps = new Map<string, number>()
    const before = new Map<string, number>()
    const prompts = new Map<string, string>()
    for (const e of log) {
      gaps.set(e.id, e.ts - (before.get(e.session_id) ?? e.ts))
      before.set(e.session_id, e.ts)
      const key = TaskTags.key(e)
      if (e.event_type === 'user_prompt' && e.intent !== '' && !prompts.has(key)) prompts.set(key, e.intent)
    }
    const positions = FlagsView.positions(data.log ?? data.events)
    const mapper = ActivityMapper.shared(data.config.mapping)
    const stages = new Map<string, StageTime>()
    const tasks = new Map<string, TaskLine>()
    const journeys = new Map<string, { session: string; ts: number; stages: string[] }>()
    const stepBefore = new Map<string, string>()
    const steps = new Map<string, { from: string; to: string; count: number }>()
    const agents = new Set<string>()
    for (const e of events) {
      const said = { event: e, number: positions.get(e.id) ?? 0 }
      const stage = e.stage || 'No stage'
      const at = stages.get(stage) ?? { stage, ms: 0, events: 0, failed: 0 }
      stages.set(stage, at)
      at.events += 1
      // the time since the session's last event is work, unless nothing happened for longer than the idle limit
      const gap = gaps.get(e.id) ?? 0
      if (gap > data.config.thresholds.idleMs) s.awayMs += gap
      else {
        s.activeMs += gap
        at.ms += gap
      }
      const failed = e.outcome.status === 'fail'
      if (e.event_type === 'tool_call') {
        s.toolCalls += 1
        if (failed) {
          s.failed += 1
          at.failed += 1
          s.failures.push(said)
        }
      }
      if (e.event_type === 'user_prompt') s.prompts += 1
      if (e.prompt_tag === 'correction') s.corrections.push(said)
      if (e.event_type === 'commit') s.commits += 1
      if (e.event_type === 'agent_spawn') agents.add(e.agent_id ?? e.id)
      s.outputTokens += e.tokens.output

      const key = TaskTags.key(e)
      const task = tasks.get(key) ?? { key, session: e.session_id, ts: e.ts, prompt: prompts.get(key) ?? '', events: 0, failed: 0, tags: [], number: said.number }
      tasks.set(key, task)
      task.events += 1
      if (failed) task.failed += 1
      for (const tag of TaskTags.of(e)) if (!task.tags.includes(tag)) task.tags.push(tag)

      const journey = journeys.get(e.session_id) ?? { session: e.session_id, ts: e.ts, stages: [] }
      journeys.set(e.session_id, journey)
      if (journey.stages[journey.stages.length - 1] !== stage) journey.stages.push(stage)

      if (e.event_type === 'stage_move') continue
      const step = `${mapper.map(e).group}`
      const last = stepBefore.get(key)
      stepBefore.set(key, step)
      if (last === undefined || last === step) continue
      const pair = `${last}\n${step}`
      const counted = steps.get(pair) ?? { from: last, to: step, count: 0 }
      counted.count += 1
      steps.set(pair, counted)
    }
    s.ended = TaskEndings.count(TaskEndings.of(data.log ?? data.events, mapper), tasks.keys())
    s.sessions = journeys.size
    s.tasks = tasks.size
    s.agentRuns = agents.size
    s.taskLines = [...tasks.values()]
    s.journeys = [...journeys.values()]
    s.nextSteps = [...steps.values()].sort((a, b) => b.count - a.count).slice(0, TOP_STEPS)
    const order = data.config.stageOrder
    const place = (stage: string): number => (order.includes(stage) ? order.indexOf(stage) : order.length)
    s.stages = [...stages.values()].sort((a, b) => place(a.stage) - place(b.stage))
    const staged = FlagsView.hasStages(events)
    const flags = FlagsView.findings(events, data.config).filter((f) => staged || !FlagsView.needsStages(f.kind))
    s.loops = flags.filter((f) => f.kind === 'loop').length
    s.findings = ReportSummary.group(flags)
    s.proposals = ProposalMaker.make(flags, events, ProposalsView.dismissed(data.dismissed), data.config).filter((p) => p.status === 'open' && !(data.applied ?? []).some((r) => r.id === p.id))
    return s
  }

  private static group(flags: Flag[]): Finding[] {
    const groups = new Map<string, Finding>()
    for (const flag of flags) {
      if (!RANK.includes(flag.kind)) continue
      const key = `${flag.kind}\n${flag.kind === 'high_cost' ? '' : flag.label}`
      const have = groups.get(key)
      if (have === undefined) groups.set(key, { flag, times: 1, evidence: [...flag.evidence] })
      else {
        have.times += 1
        // the first event of each, so the list shows where every one of them began
        have.evidence.splice(have.times - 1, 0, flag.evidence[0])
        if (flag.measure > have.flag.measure) have.flag = flag
      }
    }
    return [...groups.values()].sort((a, b) => RANK.indexOf(a.flag.kind) - RANK.indexOf(b.flag.kind) || b.times - a.times || b.flag.measure - a.flag.measure)
  }
}
