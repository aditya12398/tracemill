import type { FrictionKind, Outcome, ProcessEvent } from '../../hooks/process/event'
import type { ErrorKind } from '../../hooks/process/error-kind'
import type { Trace } from '../../hooks/process/analysis/trace-builder'

const NOW = 1_700_000_000_000

export interface CallOptions {
  id?: string
  session?: string
  tool?: string
  head?: string
  sub?: string
  path?: string
  status?: Outcome['status']
  friction?: FrictionKind
  tokens?: number
  error?: ErrorKind
}

let seq = 0

/** an invented tool call; each call gets a later timestamp than the one before */
export function call(o: CallOptions = {}): ProcessEvent {
  seq += 1
  return {
    v: 1, id: o.id ?? `e${seq}`, ts: NOW + seq * 1000, run_id: 'r', session_id: o.session ?? 's1', task_id: 't1', case: 'demo', stage: 'build',
    event_type: 'tool_call', raw_tool: o.tool ?? 'Read', command_head: o.head ?? '', command_sub: o.sub ?? '',
    file_paths: o.path === undefined ? [] : [o.path],
    actor: { kind: 'main' }, intent: '', outcome: { status: o.status ?? 'ok' },
    tokens: { input: o.tokens ?? 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
    ...(o.friction === undefined ? {} : { friction_kind: o.friction }),
    ...(o.error === undefined ? {} : { error_kind: o.error }),
  }
}

/** the friction line the recorder writes next to a failed call: no tool name, only the call's id */
export function frictionOf(e: ProcessEvent, kind: FrictionKind): ProcessEvent {
  return { ...e, id: `${e.id}:${kind === 'retry' ? 'retry' : 'err'}`, event_type: 'friction', raw_tool: '', command_head: '', command_sub: '', file_paths: [], friction_kind: kind, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 } }
}

export function trace(id: string, events: ProcessEvent[]): Trace {
  return { id, level: 'task', events }
}
