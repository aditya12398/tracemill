import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TaskProfiler } from '../../../hooks/process/analysis/task-profiler'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'

/**
 * Finished, the one rule every page shows: the task ended in a commit, or a test passed after its last failure
 * (TaskProfiler's verified end). Cost, Before and after, Setups and Paths all use it.
 * `scored` is the score's own wider count (a verified end OR at least MIN_REAL_STEPS tool calls,
 * cli/score/sqlite-measure-source.ts); no page calls that count finished.
 */
export class FinishedTasks {
  static readonly MIN_REAL_STEPS = 3

  static count(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): number {
    return TaskProfiler.of(events, config).filter((p) => p.finished).length
  }

  static scored(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): number {
    const calls = new Map<string, number>()
    for (const e of events) {
      if (e.event_type !== 'tool_call') continue
      const key = TaskTags.key(e)
      calls.set(key, (calls.get(key) ?? 0) + 1)
    }
    return TaskProfiler.of(events, config)
      .filter((p) => p.finished || (calls.get(p.key) ?? 0) >= FinishedTasks.MIN_REAL_STEPS).length
  }
}
