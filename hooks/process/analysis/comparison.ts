import type { ActivityMapper } from '../activity-map'
import { StageInferrer } from '../stages/stage-inferrer'
import type { ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import type { Flag, FlagInput } from './flags'
import { FlagFinder } from './flag-finder'
import { LoopFlag } from './loop-flag'
import { ReworkFlag } from './rework-flag'
import { TaskTags } from './task-tags'
import { TraceBuilder } from './trace-builder'

export interface StageSummary { stage: string; ms: number; tokens: number; loops: number; rework: number; flags: number }

export interface RunSummary {
  run_id: string
  stages: StageSummary[]
  total: { ms: number; tokens: number; loops: number; flags: number }
}

export interface StageDelta {
  stage: string
  a: StageSummary | null
  b: StageSummary | null
  msDelta: number
  tokensDelta: number
  loopsDelta: number
}

export interface FlagInputBase { mapper: ActivityMapper; config: ProcessConfig }

/** per-run figures the Compare tab needs beyond RunSummary */
export interface RunExtras {
  /** output tokens per stage */
  stages: Map<string, number>
  output: number
  agentRuns: number
  rework: number
}

export class RunComparison {
  static summarize(events: ProcessEvent[], runId: string, i: FlagInputBase): RunSummary {
    const run = events.filter((e) => e.run_id === runId)
    const sorted = [...run].sort((a, b) => a.ts - b.ts)
    const stages = new Map<string, StageSummary>()
    const acc = (stage: string): StageSummary => {
      const have = stages.get(stage)
      if (have) return have
      const fresh: StageSummary = { stage, ms: 0, tokens: 0, loops: 0, rework: 0, flags: 0 }
      stages.set(stage, fresh)
      return fresh
    }
    const idleMs = i.config.thresholds.idleMs
    // time counts inside a task only: the gap from one task to the next belongs to neither
    const lastTs = new Map<string, number>()
    sorted.forEach((e) => {
      const s = acc(e.stage)
      const task = TaskTags.key(e)
      const gap = e.ts - (lastTs.get(task) ?? e.ts)
      if (gap <= idleMs) s.ms += gap
      lastTs.set(task, e.ts)
      s.tokens += e.tokens.input + e.tokens.output + e.tokens.cache_write
    })

    const input: FlagInput = {
      traces: [...TraceBuilder.build(run, 'task'), ...TraceBuilder.build(run, 'run')],
      allEvents: run,
      mapper: i.mapper,
      config: i.config,
    }
    const byId = new Map(run.map((e) => [e.id, e]))
    const stageOf = (f: Flag): string | undefined => byId.get(f.evidence[0])?.stage
    const loops = LoopFlag.find(input)
    for (const f of loops) {
      const stage = stageOf(f)
      if (stage !== undefined) acc(stage).loops += 1
    }
    for (const f of ReworkFlag.find(input)) {
      const stage = stageOf(f)
      if (stage !== undefined) acc(stage).rework += f.measure
    }
    const flags = FlagFinder.all(input)
    for (const f of flags) {
      const stage = stageOf(f)
      if (stage !== undefined) acc(stage).flags += 1
    }

    const order = StageInferrer.order(i.config)
    const rank = (stage: string): number => {
      const k = order.indexOf(stage)
      return k < 0 ? order.length : k
    }
    const ordered = [...stages.values()].sort((a, b) => rank(a.stage) - rank(b.stage) || (a.stage < b.stage ? -1 : a.stage > b.stage ? 1 : 0))
    return {
      run_id: runId,
      stages: ordered,
      total: {
        ms: ordered.reduce((n, s) => n + s.ms, 0),
        tokens: ordered.reduce((n, s) => n + s.tokens, 0),
        loops: loops.length,
        flags: flags.length,
      },
    }
  }

  /** the change from a to b in whole percent; null when a is zero */
  static percent(a: number, b: number): number | null {
    if (a === 0) return null
    return Math.round(((b - a) / a) * 100) || 0
  }

  static extras(events: ProcessEvent[], runId: string, i: FlagInputBase): RunExtras {
    const run = events.filter((e) => e.run_id === runId)
    const input: FlagInput = {
      traces: [...TraceBuilder.build(run, 'task'), ...TraceBuilder.build(run, 'run')],
      allEvents: run,
      mapper: i.mapper,
      config: i.config,
    }
    const stages = new Map<string, number>()
    for (const e of run) stages.set(e.stage, (stages.get(e.stage) ?? 0) + e.tokens.output)
    const reworks = ReworkFlag.find(input)
    return {
      stages,
      output: run.reduce((n, e) => n + e.tokens.output, 0),
      agentRuns: new Set(run.filter((e) => e.event_type === 'agent_spawn' && e.agent_id).map((e) => e.agent_id)).size,
      rework: reworks.reduce((n, f) => n + f.measure, 0),
    }
  }

  static compare(a: RunSummary, b: RunSummary): StageDelta[] {
    const names = RunComparison.union(a.stages.map((s) => s.stage), b.stages.map((s) => s.stage))
    return names.map((stage): StageDelta => {
      const x = a.stages.find((s) => s.stage === stage) ?? null
      const y = b.stages.find((s) => s.stage === stage) ?? null
      return {
        stage,
        a: x,
        b: y,
        msDelta: (y?.ms ?? 0) - (x?.ms ?? 0),
        tokensDelta: (y?.tokens ?? 0) - (x?.tokens ?? 0),
        loopsDelta: (y?.loops ?? 0) - (x?.loops ?? 0),
      }
    })
  }

  /** Merges two stage lists, each already in stage order, keeping both orders. */
  private static union(first: string[], second: string[]): string[] {
    const names = [...first]
    let anchor = -1
    for (const name of second) {
      const at = names.indexOf(name)
      if (at >= 0) {
        anchor = at
      } else {
        names.splice(anchor + 1, 0, name)
        anchor += 1
      }
    }
    return names
  }
}
