import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { JsonlIngestor } from './jsonl-ingestor'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

export const FIXTURE_ROOT = '/events'

/** test helper: event logs in memory, ingested into a real store on a temp file */
export class SignalFixture {
  readonly files = new MemoryFileStore()
  readonly store = new SqliteTrajectoryStore()

  private constructor(readonly dir: string) {}

  static async create(): Promise<SignalFixture> {
    const fx = new SignalFixture(await mkdtemp(join(tmpdir(), 'tm-signal-')))
    fx.store.open(fx.dbPath)
    return fx
  }

  get dbPath(): string { return join(this.dir, 't.db') }

  ingestor(): JsonlIngestor { return new JsonlIngestor(this.files, this.store, FIXTURE_ROOT) }

  /** appends the events to a log file of the case and ingests */
  async add(events: ProcessEvent[], name = `${events[0]?.session_id ?? 's1'}.jsonl`, folder = events[0]?.case ?? 'c1'): Promise<string> {
    const path = `${FIXTURE_ROOT}/${folder}/${name}`
    await this.files.append(path, events.map((e) => EventLine.serialize(e) + '\n').join(''))
    await this.ingestor().ingestAll()
    return path
  }

  async close(): Promise<void> {
    this.store.close()
    await rm(this.dir, { recursive: true, force: true })
  }

  static event(i: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
    return {
      v: 1, id: `s1:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: 'r1', session_id: 's1', task_id: 'T-1', case: 'c1',
      stage: 'build', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: [],
      actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
      duration_ms: 5, commit_sha: '', source: 'live', approximate: false,
      ...over,
    }
  }

  /** the H-07 fixture: 5 permissions, 2 hooks, 4 MCP calls on 2 servers, 3 hits and 2 misses, 3 delays, 2 interruptions, 2 test reports, 2 thinking steps */
  static signalEvents(session = 's1', task = 'T-1', caseName = 'c1', base = 0, startTs = 1_700_000_000_000): ProcessEvent[] {
    const e = (n: number, over: Partial<ProcessEvent>): ProcessEvent =>
      SignalFixture.event(base + n, { id: `${session}:${base + n}`, session_id: session, task_id: task, case: caseName, ts: startTs + n * 1000, ...over })
    const answers: ['allow' | 'deny' | 'unknown', number][] = [['allow', 1000], ['allow', 2000], ['allow', 3000], ['deny', 0], ['unknown', 0]]
    const out: ProcessEvent[] = []
    answers.forEach(([answer, delay_ms], i) => out.push(e(i, { permission: { by: 'rule', answer, delay_ms } })))
    out.push(e(10, { hook_decision: { hook: 'guard', decision: 'ask' } }), e(11, { hook_decision: { hook: 'guard', decision: 'deny' } }))
    out.push(
      e(20, { raw_tool: 'mcp__ouroboros__ask', mcp_server: 'ouroboros' }),
      e(21, { raw_tool: 'mcp__ouroboros__ask', mcp_server: 'ouroboros', outcome: { status: 'fail' } }),
      e(22, { raw_tool: 'mcp__ouroboros__ask', mcp_server: 'ouroboros' }),
      e(23, { raw_tool: 'mcp__penpot__draw', mcp_server: 'penpot' }),
    )
    for (const [n, hit] of [true, true, true, false, false].entries()) out.push(e(30 + n, { cache_hit: hit }))
    for (const [n, s] of [10, 20, 30].entries()) out.push(e(40 + n, { event_type: 'user_prompt', raw_tool: '', response_delay_ms: s * 1000 }))
    out.push(e(50, { event_type: 'user_prompt', raw_tool: '', interrupted: true }), e(51, { event_type: 'user_prompt', raw_tool: '', interrupted: true }))
    out.push(
      e(60, { test_report: { framework: 'bun', passed: 10, failed: 1, skipped: 0 } }),
      e(61, { test_report: { framework: 'pytest', passed: 5, failed: 0, skipped: 3 } }),
    )
    out.push(e(70, { thinking_chars: 100 }), e(71, { thinking_chars: 50 }))
    return out
  }
}
