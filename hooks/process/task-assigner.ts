import type { ProcessEvent } from './event'

type Input = Pick<ProcessEvent, 'event_type' | 'stage' | 'prompt_tag' | 'agent_task'>

const TASK_START = /^Task \d+/

export class TaskAssigner {
  private n = 1
  private lastStage = ''
  private seen = false

  next(e: Input): string {
    if (this.seen && this.startsTask(e)) this.n++
    this.seen = true
    this.lastStage = e.stage
    return `T-${this.n}`
  }

  private startsTask(e: Input): boolean {
    if (e.stage !== this.lastStage) return true
    if (e.event_type === 'user_prompt' && e.prompt_tag === 'new_request') return true
    return e.event_type === 'agent_spawn' && TASK_START.test(e.agent_task ?? '')
  }
}
