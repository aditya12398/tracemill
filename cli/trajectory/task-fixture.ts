import { EventLine, type ProcessEvent } from '../../hooks/process/event'

export const ROOT = '/events'
export const CASE = 'case-a'

/** a ProcessEvent with sensible defaults; `id` and `ts` are required */
export function ev(over: Partial<ProcessEvent> & { id: string; ts: number }): ProcessEvent {
  return {
    v: 1, run_id: 'r', session_id: 's1', task_id: 'T-1', case: CASE, stage: 'Plan+build',
    event_type: 'tool_call', raw_tool: 'Read', command_head: '', command_sub: '', file_paths: [],
    actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '',
    source: 'live', approximate: false,
    ...over,
  } as ProcessEvent
}

export interface TaskSpec { session?: string; task: string; prompt: string; edits?: number; t0: number; commit?: boolean }

/** a prompt, then `edits` edits of .ts source files, then an optional commit */
export function task(spec: TaskSpec): ProcessEvent[] {
  const session = spec.session ?? 's1'
  const base = { session_id: session, task_id: spec.task }
  const out: ProcessEvent[] = [
    ev({ ...base, id: `${session}:${spec.task}:p`, ts: spec.t0, event_type: 'user_prompt', raw_tool: '', intent: spec.prompt, prompt_tag: 'new_request' }),
  ]
  for (let i = 0; i < (spec.edits ?? 0); i++) {
    out.push(ev({ ...base, id: `${session}:${spec.task}:e${i}`, ts: spec.t0 + 1000 * (i + 1), raw_tool: 'Edit', file_paths: [`/src/f${i}.ts`] }))
  }
  if (spec.commit) {
    out.push(ev({ ...base, id: `${session}:${spec.task}:c`, ts: spec.t0 + 1000 * ((spec.edits ?? 0) + 1), event_type: 'commit', raw_tool: '', commit_sha: 'abc123' }))
  }
  return out
}

export function logOf(events: ProcessEvent[]): string {
  return events.map((e) => EventLine.serialize(e)).join('\n') + '\n'
}

export function folderPath(session: string, suffix = 'jsonl'): string {
  return `${ROOT}/${CASE}/${session}.${suffix}`
}
