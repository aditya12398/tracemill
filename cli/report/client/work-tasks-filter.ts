import { ActivityMapper } from '../../../hooks/process/activity-map'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { Variants } from '../../../hooks/process/analysis/variants'
import type { ProcessEvent } from '../../../hooks/process/event'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import { Format } from '../../viewer/client/format'
import type { SettledBy } from '../task-settling'
import type { PageContext } from './page-registry'
import { WorkTasksIndex, type TaskGroup } from './work-tasks-index'
import { WORK_WORDS } from './words/work-words'

export type PillId = 'all' | 'prompts' | 'correction' | 'failed' | 'commit' | 'decision' | 'agent' | 'context_loss'
type FilterId = PillId | 'loop' | 'after-commit' | 'friction'

const SETTLED: readonly SettledBy[] = ['mark', 'logs', 'judge', 'open']

/** What the address and the reader have narrowed the task list to. */
export class WorkTasksFilter {
  static readonly PILLS: ReadonlyArray<{ id: PillId; label: string; match: (e: ProcessEvent) => boolean }> = [
    { id: 'all', label: WORK_WORDS.tasks.pills.all, match: () => true },
    { id: 'prompts', label: WORK_WORDS.tasks.pills.prompts, match: (e) => e.event_type === 'user_prompt' },
    { id: 'correction', label: WORK_WORDS.tasks.pills.correction, match: (e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction' },
    { id: 'failed', label: WORK_WORDS.tasks.pills.failed, match: (e) => e.outcome.status === 'fail' && !FailureEcho.is(e) },
    { id: 'commit', label: WORK_WORDS.tasks.pills.commit, match: (e) => e.event_type === 'commit' },
    { id: 'decision', label: WORK_WORDS.tasks.pills.decision, match: (e) => e.event_type === 'decision' },
    { id: 'agent', label: WORK_WORDS.tasks.pills.agent, match: (e) => e.event_type === 'agent_spawn' },
    { id: 'context_loss', label: WORK_WORDS.tasks.pills.context_loss, match: (e) => e.event_type === 'context_loss' },
  ]

  active: FilterId
  search: string
  private step: string
  private agent: string
  private task: string
  private file: string
  private mode: string
  private path: string
  /** who decided whether the task was done, as the Judge page counts it */
  private settled: SettledBy | null
  private ids: Set<string>
  private readonly mapper: ActivityMapper
  private readonly pathKeys = new Set<string>()
  private readonly modeObj
  private readonly modeEventIds: Set<string>
  private loops: Set<string> | null = null

  constructor(private readonly ctx: PageContext) {
    const query = ctx.route.query ?? {}
    this.mapper = ActivityMapper.shared(ctx.data.config.mapping)
    this.active = WorkTasksFilter.normalize(query.filter)
    this.search = query.q ?? ''
    this.step = (query.step ?? '').trim().toLowerCase()
    this.agent = (query.agent ?? '').trim()
    this.task = (query.task ?? '').trim()
    this.file = (query.file ?? '').trim()
    this.mode = (query.mode ?? '').trim()
    this.path = (query.path ?? '').trim()
    this.settled = SETTLED.find((by) => by === query.settled) ?? null
    this.ids = new Set((query.ids ?? '').split(',').map((s) => s.trim()).filter(Boolean))

    if (this.path) {
      for (const v of Variants.key(TraceBuilder.build(ctx.events, 'task'), this.mapper)) {
        const label = v.path.length > 0 ? v.path.map((s) => Format.step(s)).join(' → ') : WORK_WORDS.paths.emptyPath
        if (label === this.path) for (const id of v.traceIds) this.pathKeys.add(id)
      }
    }
    // ?filter=<failureModeId> is a failure-mode filter
    if (!this.mode && query.filter) {
      const candidate = query.filter.trim()
      if (ctx.data.failureModes.some((m) => m.id === candidate)) this.mode = candidate
    }
    this.modeObj = this.mode ? ctx.data.failureModes.find((m) => m.id === this.mode) ?? null : null
    this.modeEventIds = new Set((this.modeObj?.sampleEvents ?? []).map((ev) => ev.id))
  }

  clear(): void {
    this.active = 'all'
    this.search = ''
    this.step = this.agent = this.task = this.file = this.mode = this.path = ''
    this.settled = null
    this.ids = new Set()
  }

  matches(task: TaskGroup): boolean {
    if (this.ids.size > 0) return task.events.some((e) => this.ids.has(e.id))
    if (this.task && task.key !== this.task && task.taskId !== this.task) return false
    if (this.settled && this.ctx.data.judge.tasks?.by[task.key] !== this.settled) return false
    if (this.path && !this.pathKeys.has(task.key)) return false
    if (this.file && !task.events.some((e) => e.file_paths.includes(this.file))) return false
    if (this.agent && !task.events.some((e) => e.actor.agent_id === this.agent || e.agent_id === this.agent)) return false
    if (this.step && !task.events.some((e) => {
      const mapped = this.mapper.map(e)
      const g = mapped.group.toLowerCase()
      const s = mapped.step.toLowerCase()
      return g === this.step || s === this.step || `${g}s` === this.step || this.step.replace(/s\b/, '') === g
    })) return false
    if (this.mode) {
      if (this.mode === 'loop') {
        if (!this.loopKeys().has(task.key) && !task.events.some((e) => this.modeEventIds.has(e.id))) return false
      } else if (!task.events.some((e) => this.matchesMode(e))) {
        return false
      }
    }

    if (this.active === 'loop') {
      if (!this.loopKeys().has(task.key)) return false
    } else if (this.active === 'after-commit') {
      if (!WorkTasksFilter.hasAfterCommit(task)) return false
    } else if (this.active === 'friction') {
      if (!task.events.some((e) => e.event_type === 'friction' || e.friction_kind !== undefined)) return false
    } else if (this.active !== 'all') {
      const def = WorkTasksFilter.PILLS.find((p) => p.id === this.active)
      if (def && !task.events.some(def.match)) return false
    }

    const needle = this.search.trim().toLowerCase()
    if (needle === '') return true
    return task.title.toLowerCase().includes(needle) || task.events.some((e) =>
      [e.intent, e.raw_tool, e.command_head, e.command_sub, e.commit_sha, ...e.file_paths]
        .some((s) => s.toLowerCase().includes(needle)))
  }

  /** which events the filter marks; null where it picks out no events */
  matcher(): ((e: ProcessEvent) => boolean) | null {
    if (this.active === 'all' && !(this.step || this.agent || this.file || this.mode || this.path || this.ids.size > 0)) return null
    return (e) => {
      if (this.ids.size > 0) return this.ids.has(e.id)
      if (this.file) return e.file_paths.includes(this.file)
      if (this.mode) return this.mode === 'loop' ? (e.outcome.status === 'fail' || e.friction_kind !== undefined || this.modeEventIds.has(e.id)) : this.matchesMode(e)
      if (this.step) {
        const mapped = this.mapper.map(e)
        if (mapped.group.toLowerCase() === this.step || mapped.step.toLowerCase() === this.step) {
          return this.active === 'failed' ? e.outcome.status === 'fail' : true
        }
        return false
      }
      if (this.active === 'friction') return e.event_type === 'friction' || e.friction_kind !== undefined
      if (this.active === 'loop' || this.active === 'after-commit') {
        return e.outcome.status === 'fail' || e.friction_kind !== undefined || e.event_type === 'commit'
      }
      const def = WorkTasksFilter.PILLS.find((p) => p.id === this.active)
      return def ? def.match(e) : true
    }
  }

  /** what the context line names; empty when there is nothing to say */
  context(): string[] {
    const W = WORK_WORDS.tasks.context
    if (this.ids.size > 0) return [W.ids(this.ids.size)]
    const parts: string[] = []
    if (this.mode) parts.push(this.modeObj ? W.modeCount(this.modeObj.name, this.modeObj.count) : W.cause(this.mode))
    if (this.settled) parts.push(this.ctx.data.judge.tasks ? W.settled[this.settled] : W.settledNotMeasured)
    if (this.path) parts.push(W.path(this.path))
    if (this.file) parts.push(W.file(this.file))
    if (this.active === 'loop') parts.push(W.loop)
    else if (this.active === 'after-commit') parts.push(W.afterCommit)
    else if (this.active === 'friction') parts.push(W.friction)
    else if (this.active === 'failed') parts.push(W.failed)
    else if (this.active === 'correction') parts.push(W.correction)
    if (this.step) parts.push(W.step(this.step))
    if (this.agent) parts.push(W.helper(this.agent))
    if (this.task) parts.push(W.task(this.task))
    return parts
  }

  private loopKeys(): Set<string> {
    this.loops ??= WorkTasksIndex.loopKeys(this.ctx, this.mapper)
    return this.loops
  }

  private matchesMode(e: ProcessEvent): boolean {
    if (this.modeEventIds.size > 0) return this.modeEventIds.has(e.id)
    if (this.mode === 'permission_denial') return e.friction_kind === 'permission_denial'
    if (this.mode === 'hook_block') return e.friction_kind === 'hook_block'
    if (this.mode === 'tool_error') return e.friction_kind === 'tool_error' || e.outcome.status === 'fail'
    if (this.mode === 'syntax_edit') return e.outcome.status === 'fail' || e.raw_tool === 'Edit' || e.raw_tool === 'Write'
    if (this.mode === 'wrong_file') return e.event_type === 'context_loss' || e.outcome.status === 'fail'
    if (this.mode === 'cost') return (e.tokens?.output ?? 0) > 0 && e.event_type === 'model_turn'
    if (this.mode === 'rework') return e.event_type === 'stage_move' || e.friction_kind === 'retry'
    return false
  }

  private static hasAfterCommit(task: TaskGroup): boolean {
    let sawCommit = false
    for (const e of task.events) {
      if (e.event_type === 'commit') {
        sawCommit = true
      } else if (sawCommit && (e.raw_tool === 'Edit' || e.raw_tool === 'Write' || e.outcome.status === 'fail')) {
        return true
      }
    }
    return false
  }

  private static normalize(raw: string | undefined): FilterId {
    if (!raw) return 'all'
    const v = raw.toLowerCase()
    if (v === 'prompt' || v === 'prompts') return 'prompts'
    if (v === 'correction' || v === 'corrections') return 'correction'
    if (v === 'fail' || v === 'failed' || v === 'failures') return 'failed'
    if (v === 'commit' || v === 'commits') return 'commit'
    if (v === 'decision' || v === 'decisions') return 'decision'
    if (v === 'agent' || v === 'agents') return 'agent'
    if (v === 'context_loss' || v === 'context-loss') return 'context_loss'
    if (v === 'loop' || v === 'after-commit' || v === 'friction') return v
    return 'all'
  }
}
