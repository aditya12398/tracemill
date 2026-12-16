import { SCHEMA_VERSION } from './event'
import type { ProcessEvent, ReadEvent } from './event'
import { RunResolver } from './run-resolver'
import type { StageSource } from './stage-timeline'
import { TaskAssigner } from './task-assigner'

export interface EnrichContext {
  caseName: string
  manifest: string | null
  stages: StageSource
  source: 'live' | 'backfill'
  approximate: boolean
}

export class EventEnricher {
  private readonly assigner = new TaskAssigner()
  private readonly spawnTasks = new Map<string, string>()

  constructor(private readonly c: EnrichContext) {}

  complete(raw: ReadEvent): ProcessEvent {
    const stage = this.c.stages.stageAt(raw.ts)
    const inherited = raw.parent_event_id === undefined ? undefined : this.spawnTasks.get(raw.parent_event_id)
    const task_id = inherited ?? this.assigner.next({
      event_type: raw.event_type,
      stage,
      prompt_tag: raw.prompt_tag,
      agent_task: raw.agent_task,
    })
    if (raw.event_type === 'agent_spawn') this.spawnTasks.set(raw.id, task_id)
    return {
      ...raw,
      v: SCHEMA_VERSION,
      case: this.c.caseName,
      stage,
      run_id: RunResolver.resolve(this.c.caseName, this.c.manifest, raw.ts),
      task_id,
      source: this.c.source,
      approximate: this.c.approximate,
    }
  }

  completeAll(raw: ReadEvent[]): ProcessEvent[] {
    return [...raw].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((e) => this.complete(e))
  }
}
