import { ActivityMapper } from './activity-map'
import { LoopFlag } from './analysis/loop-flag'
import type { ProcessConfig } from './config'
import type { ProcessEvent } from './event'

/**
 * Watches the task in hand for a step that keeps failing, so that the user hears of it while it can still be helped.
 * Its words go to the user's screen only, never to the model.
 */
export class LiveWarning {
  private task = ''
  private steps = new Map<string, ProcessEvent[]>()
  private told = new Set<string>()
  private readonly mapper: ActivityMapper

  /** nothing from before `since` is worth a warning: it is history being read, not work going on */
  constructor(private readonly config: ProcessConfig, private readonly since: number) {
    this.mapper = ActivityMapper.shared(config.mapping)
  }

  feed(events: ProcessEvent[]): string[] {
    const warnings: string[] = []
    for (const e of events) {
      // an agent's own calls carry no task of the user's
      if (e.event_type !== 'tool_call' || e.actor?.kind === 'agent') continue
      const task = `${e.session_id}/${e.task_id}`
      if (task !== this.task) {
        this.task = task
        this.steps = new Map()
        this.told = new Set()
      }
      const { group, step } = this.mapper.map(e)
      const name = `${group}/${step}`
      const runs = [...(this.steps.get(name) ?? []), e]
      this.steps.set(name, runs)
      const warning = this.warning(step, runs)
      if (warning === null || this.told.has(name) || e.ts < this.since) continue
      this.told.add(name)
      warnings.push(warning)
    }
    return warnings
  }

  private warning(step: string, runs: ProcessEvent[]): string | null {
    const [before, last] = runs.slice(-2)
    if (last?.outcome.status === 'fail' && before.outcome.status === 'fail') return `Process: ${step} has failed twice in this task.`
    if (!LoopFlag.isLoop(runs, this.config.thresholds)) return null
    return `Process: ${step} ran ${runs.length} times in this task and failed ${runs.filter((r) => r.outcome.status === 'fail').length}.`
  }
}
