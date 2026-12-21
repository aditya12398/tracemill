import { ActivityMapper } from '../../../hooks/process/activity-map'
import { TaskEndings } from '../../../hooks/process/analysis/task-endings'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import type { ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

export interface UnitMatchedMetric {
  /** Headline formatted in the SAME unit as the public benchmark (% or min). */
  headline: string
  /** Short honest note naming the numerator/denominator and any proxy caveat. */
  detail: string
}

/**
 * Computes unit-matched metrics from recorded user events so every row in
 * Score -> Benchmarks compares % to % and minutes to minutes.
 */
export class BenchmarkMetrics {
  static forBenchmark(
    benchmarkId: string,
    events: ProcessEvent[],
    config: ProcessConfig,
  ): UnitMatchedMetric {
    if (events.length === 0) {
      return { headline: 'Not enough data yet', detail: 'Record sessions to populate this metric.' }
    }

    switch (benchmarkId) {
      case 'swe-bench-verified':
        return BenchmarkMetrics.taskResolutionPct(events, config)
      case 'tau-bench':
        return BenchmarkMetrics.toolReliabilityPct(events)
      case 'terminal-bench-2':
        return BenchmarkMetrics.shellPassPct(events)
      case 'metr-time-horizon':
        return BenchmarkMetrics.longestUnattendedMinutes(events, config)
      default:
        return { headline: 'Not enough data yet', detail: 'No matching local proxy defined.' }
    }
  }

  private static taskResolutionPct(events: ProcessEvent[], config: ProcessConfig): UnitMatchedMetric {
    const mapper = ActivityMapper.shared(config.mapping)
    const tasks = TraceBuilder.build(events, 'task')
    if (tasks.length === 0) return { headline: 'Not enough data yet', detail: 'No tasks recorded.' }
    const endings = TaskEndings.of(events, mapper)
    const counts = TaskEndings.count(endings, tasks.map((t) => t.id))
    const pct = Math.round((counts.committed / tasks.length) * 100)
    return {
      headline: `${pct}% ended committed`,
      detail: `${counts.committed} of ${tasks.length} tasks (own repo, not SWE-bench suite)`,
    }
  }

  private static toolReliabilityPct(events: ProcessEvent[]): UnitMatchedMetric {
    const calls = events.filter((e) => e.event_type === 'tool_call' && e.outcome.status !== 'unknown')
    if (calls.length === 0) return { headline: 'Not enough data yet', detail: 'No tool call outcomes recorded.' }
    const ok = calls.filter((e) => e.outcome.status === 'ok').length
    const pct = Math.round((ok / calls.length) * 100)
    return {
      headline: `${pct}% calls succeeded`,
      detail: `${ok} of ${calls.length} calls · single-run proxy (not repeated pass^k)`,
    }
  }

  private static shellPassPct(events: ProcessEvent[]): UnitMatchedMetric {
    const shell = events.filter((e) => e.raw_tool === 'Bash' && e.outcome.status !== 'unknown')
    if (shell.length === 0) return { headline: 'Not enough data yet', detail: 'No Bash command outcomes recorded.' }
    const ok = shell.filter((e) => e.outcome.status === 'ok').length
    const pct = Math.round((ok / shell.length) * 100)
    return {
      headline: `${pct}% commands passed`,
      detail: `${ok} of ${shell.length} shell commands (own CLI tasks)`,
    }
  }

  private static longestUnattendedMinutes(events: ProcessEvent[], config: ProcessConfig): UnitMatchedMetric {
    const idleMs = config.thresholds.idleMs
    const bySession = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const list = bySession.get(e.session_id)
      if (list) list.push(e)
      else bySession.set(e.session_id, [e])
    }

    let longestMs = 0
    for (const list of bySession.values()) {
      list.sort((a, b) => a.ts - b.ts)
      let runMs = 0
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1]
        const cur = list[i]
        if (cur.event_type === 'user_prompt') {
          if (runMs > longestMs) longestMs = runMs
          runMs = 0
          continue
        }
        const gap = cur.ts - prev.ts
        if (gap > 0 && gap <= idleMs) runMs += gap
      }
      if (runMs > longestMs) longestMs = runMs
    }

    if (longestMs <= 0) {
      return { headline: '< 1 min', detail: 'Active agent time between prompts (human time differs).' }
    }
    const mins = longestMs / 60_000
    const label = mins >= 10
      ? `${Math.round(mins)} min`
      : mins >= 1
        ? `${mins.toFixed(1)} min`
        : `${Math.max(1, Math.round(longestMs / 1000))} s (${mins.toFixed(2)} min)`
    return {
      headline: label,
      detail: 'Longest active stretch between prompts (idle gaps excluded; proxy for METR minutes).',
    }
  }
}
