import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import type { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'

const ROOT = '/events'

export function ev(session: string, i: number, extra: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1, id: `${session}:${i}`, ts: 1_700_000_000_000 + i * 1000, run_id: 'r', session_id: session, task_id: 't1', case: 'demo',
    stage: 'build', event_type: 'tool_call', raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: ['a.ts'],
    actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
    duration_ms: 5, commit_sha: '', source: 'live', approximate: false, ...extra,
  }
}
export async function logs(f: MemoryFileStore, n: number): Promise<void> {
  for (let s = 1; s <= n; s++) await f.write(`${ROOT}/demo/s${s}.jsonl`, [ev(`s${s}`, 1), ev(`s${s}`, 2)].map((e) => EventLine.serialize(e) + '\n').join(''))
}
