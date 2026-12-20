import type { StepRow } from '../step-row'

/** test helper: a StepRow with defaults */
export function step(over: Partial<StepRow> & { id: string }): StepRow {
  return {
    case_name: 'c1', session_id: 's1', task_id: 'T-1', ts: 1000, stage: 'build', event_type: 'tool_call', tool: 'Edit',
    cmd_head: '', cmd_sub: '', outcome: 'ok', tokens_in: 0, tokens_out: 0, cache_read: 0, cache_write: 0, duration_ms: 0,
    actor_kind: 'main', agent_type: '', model: '', friction_kind: '', failure_mode_id: '', commit_sha: '',
    src_file: `/log/${over.case_name ?? 'c1'}.jsonl`, src_offset: 0, files: [],
    ...over,
  }
}
