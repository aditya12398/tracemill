import { LoopFlag } from '../../../hooks/process/analysis/loop-flag'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import type { ActivityMapper } from '../../../hooks/process/activity-map'
import type { ProcessEvent } from '../../../hooks/process/event'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import type { PageContext } from './page-registry'
import { SessionLabels } from './session-labels'
import { WORK_WORDS } from './words/work-words'

export interface TaskGroup {
  key: string
  taskId: string
  sessionId: string
  title: string
  started: number
  events: ProcessEvent[]
  hasCorrection: boolean
  failedCount: number
  /** null where a single event leaves nothing to time */
  durationMs: number | null
}

export interface TaskSession {
  id: string
  name: string
  /** start of its newest task */
  latest: number
  /** oldest first */
  tasks: TaskGroup[]
}

/** The tasks of the shown events, and the sessions that hold them. */
export class WorkTasksIndex {
  /** oldest first */
  static tasks(events: ProcessEvent[], fullLog: ProcessEvent[]): TaskGroup[] {
    const prompts = new Map<string, string>()
    for (const e of [...fullLog].sort((a, b) => a.ts - b.ts)) {
      const key = TaskTags.key(e)
      if (e.event_type === 'user_prompt' && e.intent !== '' && !prompts.has(key)) prompts.set(key, e.intent)
    }
    const groups = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      const key = TaskTags.key(e)
      const list = groups.get(key)
      if (list) list.push(e)
      else groups.set(key, [e])
    }
    const out = [...groups].map(([key, list]): TaskGroup => {
      list.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
      const first = list[0]
      const last = list[list.length - 1]
      return {
        key,
        taskId: first.task_id,
        sessionId: first.session_id,
        title: prompts.get(key) ?? WORK_WORDS.tasks.noPrompt,
        started: first.ts,
        events: list,
        hasCorrection: list.some((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction'),
        failedCount: list.filter((e) => e.outcome.status === 'fail' && !FailureEcho.is(e)).length,
        durationMs: list.length < 2 ? null : Math.max(0, last.ts - first.ts),
      }
    })
    return out.sort((a, b) => a.started - b.started || (a.key < b.key ? -1 : 1))
  }

  /** newest first; a session with no name is numbered as Findings numbers it */
  static sessions(tasks: TaskGroup[], events: ProcessEvent[], names: Record<string, string> = {}): TaskSession[] {
    const labels = SessionLabels.of(events)
    const found = new Map<string, TaskSession>()
    for (const task of tasks) {
      let session = found.get(task.sessionId)
      if (!session) {
        session = { id: task.sessionId, name: names[task.sessionId] || (labels.get(task.sessionId) ?? 'Session 1'), latest: 0, tasks: [] }
        found.set(task.sessionId, session)
      }
      session.tasks.push(task)
      session.latest = Math.max(session.latest, task.started)
    }
    return [...found.values()].sort((a, b) => b.latest - a.latest || (a.id < b.id ? -1 : 1))
  }

  static loopKeys(ctx: PageContext, mapper: ActivityMapper): Set<string> {
    const traces = TraceBuilder.build(ctx.events, 'task')
    const flags = LoopFlag.find({ traces, allEvents: ctx.events, mapper, config: ctx.data.config })
    return new Set(flags.map((f) => f.trace_id))
  }
}
