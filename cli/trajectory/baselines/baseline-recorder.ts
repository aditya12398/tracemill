import { ActivityMapper } from '../../../hooks/process/activity-map'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import type { FileStore } from '../../../hooks/process/file-store'
import { SessionEventReader } from '../session-event-reader'
import type { TaskRow } from '../task-row'
import type { TrajectoryStore } from '../trajectory-store'
import type {
  BaselineMeasure, BaselineReport, EvidenceLink, FirstStep, TaskBaseline, TypeBaseline,
} from './baseline-types'
import { type Detector, type DetectorChecks, NoDetectorChecks } from './detector-checks'
import { FileTimeBuilder } from './file-time-builder'
import { MistakeEvidence } from './mistake-evidence'

const FIRST_STEPS = 5
const DETECTORS: Detector[] = ['correction', 'loop', 'rework']

/** computes the "before" numbers from the logs and the trajectory database, and stores them with their evidence */
export class BaselineRecorder {
  private readonly reader: SessionEventReader

  constructor(
    files: FileStore,
    private readonly store: TrajectoryStore,
    eventsRoot: string,
    private readonly checks: DetectorChecks = new NoDetectorChecks(),
    private readonly config: ProcessConfig = DEFAULT_CONFIG,
    private readonly now: () => number = Date.now,
  ) {
    this.reader = new SessionEventReader(files, eventsRoot)
  }

  async record(onProgress?: (done: number, total: number) => void): Promise<BaselineReport> {
    const sessions = this.store.indexedSessions()
    const modes = BaselineRecorder.modeCounts(this.store.failureModeCounts())
    const tasks: TaskBaseline[] = []
    const firstSteps: FirstStep[] = []
    const pending: { task_id: string; measure: BaselineMeasure; ids: string[] }[] = []
    const mapper = ActivityMapper.shared(this.config.mapping)
    const conf = (d: Detector) => (this.checks.passed(d) ? 'locked' : 'low') as 'locked' | 'low'

    for (const [index, s] of sessions.entries()) {
      const events = await this.readSession(s.case_name, s.session_id)
      if (events.length > 0) {
        const evidence = MistakeEvidence.of(events, this.config)
        const traces = new Map(TraceBuilder.build(events, 'task').map((t) => [t.id, t.events]))
        for (const row of this.store.tasksOfSession(s.session_id)) {
          const list = traces.get(row.id) ?? []
          const calls = list.filter((e) => e.event_type === 'tool_call').slice(0, FIRST_STEPS)
          const ids = evidence.get(row.id)
          tasks.push(BaselineRecorder.baseline(row, calls.length, modes.get(row.id) ?? '', conf))
          calls.forEach((e, i) => {
            const a = mapper.map(e)
            firstSteps.push({
              task_id: row.id, pos: i + 1, step_id: e.id, activity_group: a.group, activity_step: a.step, tool: e.raw_tool,
              outcome: e.outcome.status, files: e.file_paths.length, src_file: '', src_offset: 0,
            })
          })
          pending.push(
            { task_id: row.id, measure: 'correction', ids: ids?.correction ?? [] },
            { task_id: row.id, measure: 'loop', ids: ids?.loop ?? [] },
            { task_id: row.id, measure: 'rework', ids: ids?.rework ?? [] },
            { task_id: row.id, measure: 'span', ids: list.length === 0 ? [] : [list[0]!.id, list[list.length - 1]!.id] },
          )
        }
      }
      onProgress?.(index + 1, sessions.length)
    }

    const refs = this.store.stepRefs([...new Set([...pending.flatMap((p) => p.ids), ...firstSteps.map((f) => f.step_id)])])
    const evidence: EvidenceLink[] = []
    for (const p of pending) {
      let pos = 0
      for (const id of p.ids) {
        const ref = refs.get(id)
        if (ref) evidence.push({ task_id: p.task_id, measure: p.measure, pos: ++pos, step_id: id, ...ref })
      }
    }
    const first = firstSteps.filter((f) => refs.has(f.step_id)).map((f) => ({ ...f, ...refs.get(f.step_id)! }))
    const types = BaselineRecorder.types(tasks)
    const { files, evidence: fileEvidence } = new FileTimeBuilder(this.store).build()
    this.store.replaceBaselines({ tasks, evidence, firstSteps: first, types, files, fileEvidence, computedAt: this.now() })
    return {
      tasks: tasks.length, evidence: evidence.length, files: files.length, types: types.length,
      lowConfidence: DETECTORS.filter((d) => !this.checks.passed(d)),
    }
  }

  private async readSession(caseName: string, session: string): Promise<ProcessEvent[]> {
    try {
      return await this.reader.read(SessionEventReader.folderOf(caseName), session)
    } catch {
      return []
    }
  }

  private static baseline(row: TaskRow, first5: number, failureModes: string, conf: (d: Detector) => 'locked' | 'low'): TaskBaseline {
    return {
      task_id: row.id, session_id: row.session_id, case_name: row.case_name, type_tag: row.type_tag, mode: row.mode, outcome: row.outcome,
      finished: row.finished, corrections: row.corrections, loops: row.loops, rework: row.rework,
      mistakes: row.corrections + row.loops + row.rework,
      correction_conf: conf('correction'), loop_conf: conf('loop'), rework_conf: conf('rework'), first5_count: first5,
      wall_ms: row.wall_ms, active_ms: row.active_ms, tokens_in: row.tokens_in, tokens_out: row.tokens_out,
      cache_read: row.cache_read, cache_write: row.cache_write, failure_modes: failureModes,
    }
  }

  /** task id to 'id:n,id:n' sorted by id */
  private static modeCounts(rows: { session_id: string; task_id: string; failure_mode_id: string; n: number }[]): Map<string, string> {
    const by = new Map<string, { id: string; n: number }[]>()
    for (const r of rows) {
      const key = `${r.session_id}/${r.task_id}`
      const list = by.get(key)
      if (list) list.push({ id: r.failure_mode_id, n: r.n })
      else by.set(key, [{ id: r.failure_mode_id, n: r.n }])
    }
    return new Map([...by].map(([key, list]) => [key, list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((m) => `${m.id}:${m.n}`).join(',')]))
  }

  /** the lower of the two middle values for an even count */
  private static median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b)
    return sorted.length === 0 ? 0 : sorted[(sorted.length - 1) >> 1]!
  }

  private static types(tasks: TaskBaseline[]): TypeBaseline[] {
    const groups = new Map<string, TaskBaseline[]>()
    for (const t of tasks) {
      const list = groups.get(t.type_tag)
      if (list) list.push(t)
      else groups.set(t.type_tag, [t])
    }
    const sum = (xs: number[]): number => xs.reduce((n, x) => n + x, 0)
    return [...groups]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([type_tag, list]) => {
        const wall = list.map((t) => t.wall_ms)
        const active = list.map((t) => t.active_ms)
        const tokens = list.map((t) => t.tokens_in + t.tokens_out)
        return {
          type_tag, tasks: list.length, finished_tasks: list.filter((t) => t.finished).length,
          wall_ms_total: sum(wall), wall_ms_median: BaselineRecorder.median(wall),
          active_ms_total: sum(active), active_ms_median: BaselineRecorder.median(active),
          tokens_total: sum(tokens), tokens_median: BaselineRecorder.median(tokens),
        }
      })
  }
}
