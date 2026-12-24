import { ActivityMapper } from '../../../hooks/process/activity-map'
import { ProblemSteps } from './problem-steps'
import { TaskEndings } from '../../../hooks/process/analysis/task-endings'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import type { ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { CostModel } from '../client/cost-model'
import { CostWindow } from '../client/cost-window'
import { FinishedTasks } from '../client/finished-tasks'
import { WorkFlowModel } from '../client/work-flow-model'
import type { FailureModeSummary, ReportData } from '../report-data'
import type { TaskSettling } from '../task-settling'
import type { Fact, FactId } from './fact'
import { FactCatalogue } from './fact-catalogue'
import { FactMath } from './fact-math'
import { ToolCalls } from './tool-calls'

export interface FactInput {
  events: ProcessEvent[]
  /** every event of the report, for task endings that look past a filter */
  allEvents: ProcessEvent[]
  config: ProcessConfig
  failureModes: FailureModeSummary[]
  failuresTotal: number
  judgeActive: string
  judgeAnswers: { yes: number; no: number; unsure: number } | undefined
  scoredTasks: number | null
  /** who decided each scored task; undefined when that was not worked out */
  settling?: TaskSettling
}

/** Computes every figure of the report once, from one rule each (see FactCatalogue). Pure: no clock, no DOM, no network. */
export class ReportFacts {
  static inputOf(data: ReportData, events: ProcessEvent[]): FactInput {
    return {
      events,
      allEvents: data.events,
      config: data.config,
      failureModes: data.failureModes,
      failuresTotal: data.failures.total,
      judgeActive: data.judge.active,
      judgeAnswers: data.judge.answers,
      scoredTasks: data.score ? data.score.counts.inScope : null,
      settling: data.judge.tasks,
    }
  }

  static compute(input: FactInput): Fact[] {
    const { events, config } = input
    const out: Fact[] = []
    const put = (id: FactId, value: number | null, n: number): void => {
      const e = FactCatalogue.entry(id)
      out.push({ id, value, unit: e.unit, base: e.base, n, rule: e.rule, template: e.template })
    }

    const tasks = new Set(events.map((e) => TaskTags.key(e))).size
    const sessions = new Set(events.map((e) => e.session_id)).size
    // a count of what was recorded: 0 when nothing was, which is true
    put('tasks.all', tasks, tasks)
    put('sessions.all', sessions, sessions)
    const finished = FinishedTasks.count(events, config)
    put('tasks.finished', tasks > 0 ? finished : null, tasks)
    put('tasks.scored', input.scoredTasks, input.scoredTasks ?? 0)

    const mapper = ActivityMapper.shared(config.mapping)
    const traces = TraceBuilder.build(events, 'task')
    const endings = TaskEndings.count(TaskEndings.of(input.allEvents, mapper), traces.map((t) => t.id))
    const withPath = endings.corrected + endings.failing + endings.committed + endings.passed + endings.none
    put('tasks.committed', withPath > 0 ? endings.committed : null, withPath)

    const calls = ToolCalls.of(events)
    const failedCalls = ToolCalls.failed(events).length
    put('calls.total', calls.length > 0 ? calls.length : null, calls.length)
    put('calls.failed', calls.length > 0 ? failedCalls : null, calls.length)
    put('calls.failedPct', FactMath.pct(failedCalls, calls.length), calls.length)

    const tokens = events.reduce((sum, e) => sum + (e.tokens?.output ?? 0), 0)
    put('tokens.output', tokens > 0 ? tokens : null, events.length)

    const flow = WorkFlowModel.build(events, config)
    const stepMs = flow.steps.reduce((sum, s) => sum + s.totalMs, 0)
    const stepCount = flow.steps.reduce((sum, s) => sum + s.count, 0)
    put('time.loopShare', flow.loopBand ? flow.loopBand.sharePct : null, stepCount)
    const tests = flow.steps.find((s) => s.id === 'Runs tests')
    put('time.testsShare', tests && tests.timeShare !== null && flow.agentMs > 0 ? FactMath.share(tests.timeShare) : null, stepCount)
    put('tests.runs', tests ? tests.count : null, tests?.count ?? 0)
    put('tests.failed', tests ? tests.failed : null, tests?.count ?? 0)
    put('tests.failedPct', tests ? FactMath.pct(tests.failed, tests.count) : null, tests?.count ?? 0)

    const window = CostWindow.of(events)
    const bars = window.events.length > 0 ? CostModel.days(window.events, window.from, window.to, config) : []
    let thinking = 0
    let waiting = 0
    let all = 0
    for (const b of bars) {
      thinking += b.thinkingMs
      waiting += b.waitingMs
      all += b.thinkingMs + b.waitingMs + b.otherMs
    }
    put('time.thinkingShare', FactMath.pct(thinking, all), window.events.length)
    put('time.waitingShare', FactMath.pct(waiting, all), window.events.length)

    // steps the rules found a problem on, each step once even when two patterns flag it (failures.total counts rows, one per kind of problem)
    const findings = ProblemSteps.count(input.failureModes)
    put('findings.total', findings, input.failureModes.length)

    const a = input.judgeAnswers
    const checked = a ? a.yes + a.no + a.unsure : 0
    put('judge.checked', input.judgeActive === '' && checked === 0 ? null : checked, checked)

    const s = input.settling
    const settled = s === undefined || s.marksError !== undefined ? null : s
    const looked = settled === null ? 0 : settled.counts.mark + settled.counts.logs + settled.counts.judge + settled.counts.open
    for (const by of ['mark', 'logs', 'judge', 'open'] as const) put(`settled.${by}`, settled === null || looked === 0 ? null : settled.counts[by], looked)
    put('settled.disagreements', settled === null || settled.judged === 0 ? null : settled.disagreements.length, settled?.judged ?? 0)

    // catalogue order, so facts.json reads the same every time
    const order = new Map(FactCatalogue.ENTRIES.map((e, i) => [e.id, i]))
    return out.sort((x, y) => order.get(x.id)! - order.get(y.id)!)
  }

  static byId(facts: Fact[]): Map<FactId, Fact> {
    return new Map(facts.map((f) => [f.id, f]))
  }
}
