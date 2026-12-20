import type { ProcessEvent } from '../../hooks/process/event'
import type { StepRow } from './step-row'

/** files kept per step; the step table keeps at most this many (see SqliteTrajectoryStore) */
const FILES_MAX = 10

/** maps one parsed event to the step row it is stored as */
export class StepMapper {
  static fromEvent(e: ProcessEvent, srcFile: string, srcOffset: number): StepRow {
    return {
      id: e.id,
      case_name: e.case ?? '',
      session_id: e.session_id ?? '',
      task_id: e.task_id ?? '',
      ts: e.ts ?? 0,
      stage: e.stage ?? '',
      event_type: e.event_type ?? '',
      tool: e.raw_tool ?? '',
      cmd_head: e.command_head ?? '',
      cmd_sub: e.command_sub ?? '',
      outcome: e.outcome?.status ?? 'unknown',
      tokens_in: e.tokens?.input ?? 0,
      tokens_out: e.tokens?.output ?? 0,
      cache_read: e.tokens?.cache_read ?? 0,
      cache_write: e.tokens?.cache_write ?? 0,
      duration_ms: e.duration_ms ?? 0,
      actor_kind: e.actor?.kind ?? '',
      agent_type: e.actor?.agent_type ?? '',
      model: e.actor?.model ?? '',
      friction_kind: e.friction_kind ?? '',
      failure_mode_id: '',
      commit_sha: e.commit_sha ?? '',
      src_file: srcFile,
      src_offset: srcOffset,
      files: (e.file_paths ?? []).slice(0, FILES_MAX),
    }
  }
}
