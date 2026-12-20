import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine, type ProcessEvent } from '../../hooks/process/event'
import type { CliEnv } from '../commands/cli-env'
import { NodeFileStore } from '../node-file-store'

export const FIXTURE_EVENTS = 200

/** test helper: a temp pipeline folder with 3 cases, 200 events and 2 malformed lines */
export class MigrateFixture {
  readonly out: string[] = []
  readonly err: string[] = []
  clock = new Date(2026, 0, 2, 3, 4, 5).getTime()

  private constructor(readonly pipelineDir: string) {}

  static async create(withEvents = true): Promise<MigrateFixture> {
    const fx = new MigrateFixture(await mkdtemp(join(tmpdir(), 'tm-migrate-')))
    if (withEvents) await fx.seed()
    return fx
  }

  get eventsRoot(): string { return join(this.pipelineDir, 'events') }
  get dbPath(): string { return join(this.pipelineDir, 'trajectories.db') }
  get backups(): string { return join(this.pipelineDir, 'backups') }

  env(): CliEnv {
    return {
      pipelineDir: this.pipelineDir,
      eventsRoot: this.eventsRoot,
      out: (s) => this.out.push(s),
      err: (s) => this.err.push(s),
      files: new NodeFileStore(),
      now: () => this.clock,
    }
  }

  private async seed(): Promise<void> {
    const sizes = [80, 70, 50]
    for (const [c, n] of sizes.entries()) {
      const dir = join(this.eventsRoot, `case-${c}`)
      await mkdir(dir, { recursive: true })
      const lines = Array.from({ length: n }, (_, i) => EventLine.serialize(MigrateFixture.event(c, i)) + '\n')
      if (c === 0) lines.splice(5, 0, 'not json\n')
      if (c === 1) lines.splice(9, 0, '{"broken":\n')
      await writeFile(join(dir, `s${c}.jsonl`), lines.join(''))
    }
  }

  private static event(c: number, i: number): ProcessEvent {
    return {
      v: 1, id: `s${c}:${i}`, ts: 1_700_000_000_000 + i * 1500, run_id: 'r1', session_id: `s${c}`, task_id: 't1', case: `case-${c}`,
      stage: 'build', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: [],
      actor: { kind: 'main' }, intent: '', outcome: { status: 'ok' }, tokens: { input: 1, output: 1, cache_read: 0, cache_write: 0 },
      duration_ms: 5, commit_sha: '', source: 'live', approximate: false,
    }
  }
}
