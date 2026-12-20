import type { StepRow } from '../trajectory/step-row'

let clock = 0

/** test helper: a StepRow with defaults; ts rises by 1000 per call */
export class StepFixture {
  static row(partial: Partial<StepRow> = {}): StepRow {
    clock += 1000
    return {
      id: `e${clock}`, case_name: 'c1', session_id: 's1', task_id: 'T-1', ts: clock, stage: 'build',
      event_type: 'tool_call', tool: 'Bash', cmd_head: '', cmd_sub: '',
      outcome: 'ok', tokens_in: 0, tokens_out: 0, cache_read: 0, cache_write: 0,
      duration_ms: 0, actor_kind: 'main', agent_type: '', model: '', friction_kind: '',
      failure_mode_id: '', commit_sha: '', src_file: '/log/a.jsonl', src_offset: 0, files: [],
      ...partial,
    }
  }
}
