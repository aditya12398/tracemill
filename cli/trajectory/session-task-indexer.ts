import { ActivityMapper } from '../../hooks/process/activity-map'
import { TaskEndings } from '../../hooks/process/analysis/task-endings'
import { TaskProfiler, type TaskProfile } from '../../hooks/process/analysis/task-profiler'
import { TraceBuilder, type Trace } from '../../hooks/process/analysis/trace-builder'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { EventMerger } from '../../hooks/process/event-merger'
import type { FileStore } from '../../hooks/process/file-store'
import { Harness } from '../../hooks/process/harness'
import { ModeMapper } from './mode-mapper'
import { SessionEventReader } from './session-event-reader'
import type { IndexTarget, SessionIndexer } from './session-indexer'
import { NoLabels, type SessionLabels } from './session-labels'
import type { SessionRow } from './session-row'
import type { TaskRow } from './task-row'
import type { TrajectoryStore } from './trajectory-store'

const HEAD_CODE_POINTS = 80

/** builds the session and task rows of each target from its event logs and stores them */
export class SessionTaskIndexer implements SessionIndexer {
  private readonly reader: SessionEventReader

  constructor(
    files: FileStore,
    private readonly store: TrajectoryStore,
    eventsRoot: string,
    private readonly config: ProcessConfig = DEFAULT_CONFIG,
    private readonly labels: SessionLabels = new NoLabels(),
  ) {
    this.reader = new SessionEventReader(files, eventsRoot)
  }

  async index(targets: IndexTarget[]): Promise<number> {
    // once per session: its log may lie in several folders, when the work moved between projects or worktrees
    const unique = new Map<string, Set<string>>()
    for (const { folder, session } of targets) {
      const folders = unique.get(session) ?? new Set(this.store.casesOfSession(session).map((c) => SessionEventReader.folderOf(c)))
      unique.set(session, folders.add(folder))
    }
    let written = 0
    let failed = 0
    let lastError: unknown = null
    for (const [session, folders] of unique) {
      try {
        written += await this.indexOne(session, [...folders].sort())
      } catch (error) {
        failed++
        lastError = error
      }
    }
    if (unique.size > 0 && failed === unique.size) throw lastError
    return written
  }

  private async indexOne(id: string, folders: string[]): Promise<number> {
    const events = EventMerger.merge(await Promise.all(folders.map((folder) => this.reader.read(folder, id))))
    if (this.store.onlyRulesChanged(id) && this.lostSome(id, events)) {
      this.store.keepTasks(id)
      return 0
    }
    if (events.length === 0) return 0
    const mapper = ActivityMapper.shared(this.config.mapping)
    const traces = new Map<string, Trace>(TraceBuilder.build(events, 'task').map((t) => [t.id, t]))
    const endings = TaskEndings.of(events, mapper)
    const rows: TaskRow[] = []
    for (const profile of TaskProfiler.of(events, this.config)) {
      const trace = traces.get(profile.key)
      if (trace) rows.push(this.taskRow(profile, trace.events, endings.get(profile.key) ?? 'none', mapper))
    }
    const session = await this.sessionRow(id, events)
    this.store.transaction(() => this.store.replaceSessionTasks(session, rows))
    return rows.length
  }

  /** steps are stored that the log no longer holds: written again, the tasks would come out poorer */
  private lostSome(session: string, events: ProcessEvent[]): boolean {
    const have = new Set(events.map((e) => e.id))
    return this.store.stepsBySession(session).some((s) => !have.has(s.id))
  }

  private taskRow(profile: TaskProfile, events: ProcessEvent[], outcome: TaskRow['outcome'], mapper: ActivityMapper): TaskRow {
    const calls = events.filter((e) => e.event_type === 'tool_call')
    const editCount = calls.filter((e) => {
      const group = mapper.map(e).group
      return group === 'Edit code' || group === 'Edit test'
    }).length
    const ended = events.reduce((max, e) => Math.max(max, e.ts), profile.started)
    const sum = (pick: (e: ProcessEvent) => number | undefined): number => events.reduce((n, e) => n + (pick(e) ?? 0), 0)
    return {
      id: profile.key,
      session_id: profile.session_id,
      task_id: profile.task_id,
      case_name: profile.case,
      prompt_head: Array.from(profile.request).slice(0, HEAD_CODE_POINTS).join(''),
      started: profile.started,
      ended,
      type_tag: profile.problem_class,
      type_reason: profile.reason,
      mode: ModeMapper.of(profile.problem_class, editCount),
      outcome,
      finished: profile.finished,
      steps_to_finish: profile.steps ?? -1,
      step_count: calls.length,
      failed_steps: calls.filter((e) => e.outcome.status === 'fail').length,
      commit_count: events.filter((e) => e.event_type === 'commit').length,
      edit_count: editCount,
      corrections: profile.corrections ?? 0,
      loops: profile.loops,
      rework: profile.rework,
      tokens_in: sum((e) => e.tokens?.input),
      tokens_out: sum((e) => e.tokens?.output),
      cache_read: sum((e) => e.tokens?.cache_read),
      cache_write: sum((e) => e.tokens?.cache_write),
      wall_ms: ended - profile.started,
      active_ms: sum((e) => e.duration_ms),
    }
  }

  private async sessionRow(session: string, events: ProcessEvent[]): Promise<SessionRow> {
    const first = events[0]!
    let started = first.ts
    let ended = first.ts
    for (const e of events) {
      if (e.ts < started) started = e.ts
      if (e.ts > ended) ended = e.ts
    }
    const [title, branch] = await Promise.all([
      SessionTaskIndexer.label(() => this.labels.titles([session]), session),
      SessionTaskIndexer.label(() => this.labels.branches([session]), session),
    ])
    const fromLog = events.find((e) => e.event_type === 'session_start' && typeof e.git_branch === 'string' && e.git_branch !== '')?.git_branch ?? ''
    const harness = Harness.of(events.find((e) => e.harness !== undefined) ?? first)
    return { id: session, case_name: first.case, project: first.case, started, ended, branch: branch === '' ? fromLog : branch, title, harness }
  }

  private static async label(load: () => Promise<Record<string, string>>, session: string): Promise<string> {
    try {
      return (await load())[session] ?? ''
    } catch {
      return ''
    }
  }
}
