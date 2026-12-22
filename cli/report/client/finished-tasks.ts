import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { TaskProfiler } from '../../../hooks/process/analysis/task-profiler'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'

/**
 * The score's rule for a finished task, for client pages that only have events
 * (cli/score/sqlite-measure-source.ts): a verified end (TaskProfiler's finished) OR at least MIN_REAL_STEPS tool calls.
 * Cost and Before and after both use it, so their counts match the Score page.
 */
export class FinishedTasks {
  static readonly MIN_REAL_STEPS = 3

  static count(events: ProcessEvent[], config: ProcessConfig = DEFAULT_CONFIG): number {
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
