import { ActivityMapper } from '../activity-map'
import type { ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import { RunResolver } from '../run-resolver'

export const INFERRED = ['Explore', 'Plan', 'Build', 'Test', 'Fix', 'Ship']

const PLAN_FILE = /(^|\/)(plans|specs)\/.*\.md$|(^|\/)[^/]*PLAN[^/]*\.md$/i
const BROWSER = /^mcp__(claude-in-chrome|playwright|maestro)__/
const PLAN_TOOLS = new Set(['EnterPlanMode', 'ExitPlanMode'])

interface Task { stage: string; edited: boolean; command: string }

/** What one session has shown so far. A failed test run, and the fact that code changed, outlive the task. */
class Session {
  private readonly tasks = new Map<string, Task>()
  private failing = false
  private changed = false

  constructor(private readonly mapper: ActivityMapper, private readonly commands: Record<string, string>) {}

  stageOf(e: ProcessEvent): string {
    let task = this.tasks.get(e.task_id)
    if (!task) this.tasks.set(e.task_id, (task = { stage: 'Explore', edited: false, command: '' }))
    const activity = this.mapper.map(e).group
    const editing = activity === 'Edit code' || activity === 'Edit test'
    const planFile = editing && e.file_paths.some((p) => PLAN_FILE.test(p))
    const next = this.next(e, activity, editing, planFile, task.edited)
    if (editing && !planFile) task.edited = this.changed = true
    task.command = this.commandStage(e) || task.command
    // shipping is the commit or push itself: the work after it is whatever came before
    if (next === 'Ship') return task.command || next
    if (next) task.stage = next
    return task.command || task.stage
  }

  /** The stage this event starts, or '' to stay in the current one. */
  private next(e: ProcessEvent, activity: string, editing: boolean, planFile: boolean, edited: boolean): string {
    if (planFile) return 'Plan'
    if (editing) return this.failing ? 'Fix' : 'Build'
    if (activity === 'Run tests') {
      this.failing = e.outcome.status === 'fail'
      return 'Test'
    }
    if (activity === 'Commit' || (activity === 'Git' && e.command_sub === 'push')) return 'Ship'
    // looking at the running app once code has changed is checking it
    if (this.changed && BROWSER.test(e.raw_tool)) return 'Test'
    if (edited) return ''
    if (activity === 'Ask user' || PLAN_TOOLS.has(e.raw_tool)) return 'Plan'
    return activity === 'Read code' || activity === 'Research' ? 'Explore' : ''
  }

  private commandStage(e: ProcessEvent): string {
    if (e.raw_tool !== 'Skill' && e.raw_tool !== 'Command') return ''
    // a plugin skill is `plugin:name`; the config may give either form
    return this.commands[e.command_head] ?? this.commands[e.command_head.split(':').at(-1) ?? ''] ?? ''
  }
}

/** Gives stages to sessions that have none of their own: no manifest and no tracker file. */
export class StageInferrer {
  static apply(events: ProcessEvent[], config: ProcessConfig): ProcessEvent[] {
    const staged = new Set(
      events.filter((e) => e.event_type === 'stage_move' || !RunResolver.isDated(e.run_id)).map((e) => e.session_id),
    )
    const mapper = ActivityMapper.shared(config.mapping)
    const sessions = new Map<string, Session>()
    const found = new Map<ProcessEvent, string>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      if (staged.has(e.session_id)) continue
      let session = sessions.get(e.session_id)
      if (!session) sessions.set(e.session_id, (session = new Session(mapper, config.stages?.commands ?? {})))
      found.set(e, session.stageOf(e))
    }
    return events.map((e) => {
      const stage = found.get(e)
      return stage === undefined ? e : { ...e, stage }
    })
  }

  /** The configured order followed by every other stage name this config can produce. */
  static order(config: ProcessConfig): string[] {
    const more = [...(config.stages?.tracker?.names ?? []), ...INFERRED, ...Object.values(config.stages?.commands ?? {})]
    return [...new Set([...config.stageOrder, ...more])]
  }
}
