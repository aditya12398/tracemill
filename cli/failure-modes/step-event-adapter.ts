import type { ProcessEvent, FrictionKind } from '../../hooks/process/event'
import { SCHEMA_VERSION } from '../../hooks/process/event'
import type { StepRow } from '../trajectory/step-row'

/** a StepRow read back as the ProcessEvent the flag detectors take */
export class StepEventAdapter {
  static toEvent(row: StepRow): ProcessEvent {
    return {
      v: SCHEMA_VERSION,
      id: row.id,
      ts: row.ts,
      run_id: row.session_id,
      session_id: row.session_id,
      task_id: row.task_id,
      case: row.case_name,
      stage: row.stage,
      event_type: row.event_type as ProcessEvent['event_type'],
      raw_tool: row.tool,
      command_head: row.cmd_head,
      command_sub: row.cmd_sub,
      file_paths: row.files,
      actor: {
        kind: row.actor_kind === 'agent' ? 'agent' : 'main',
        ...(row.agent_type !== '' ? { agent_type: row.agent_type } : {}),
        ...(row.model !== '' ? { model: row.model } : {}),
      },
      intent: '',
      outcome: { status: row.outcome },
      tokens: { input: row.tokens_in, output: row.tokens_out, cache_read: row.cache_read, cache_write: row.cache_write },
      duration_ms: row.duration_ms,
      commit_sha: row.commit_sha,
      source: 'live',
      approximate: false,
      ...(row.friction_kind !== '' ? { friction_kind: row.friction_kind as FrictionKind } : {}),
    }
  }

  static toEvents(rows: StepRow[]): ProcessEvent[] {
    return rows.map((row) => StepEventAdapter.toEvent(row))
  }
}
