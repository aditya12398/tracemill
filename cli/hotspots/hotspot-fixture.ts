import { Database } from 'bun:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'

export interface FxStep {
  id: string
  ts: number
  session?: string
  task?: string
  case?: string
  tool?: string
  head?: string
  sub?: string
  outcome?: 'ok' | 'fail' | 'unknown'
  friction?: string
  mode?: string
  ms?: number
  tin?: number
  tout?: number
  event?: string
  files?: string[]
  tag?: string
  intent?: string
}

/** test helper: a real trajectory database on a temp file, filled through its own connection */
export class HotspotFixture {
  readonly path: string
  private readonly db: Database
  private n = 0

  constructor(options: { promptColumns?: boolean; version?: number } = {}) {
    this.path = join(mkdtempSync(join(tmpdir(), 'tm-hot-')), 'trajectories.db')
    const store = new SqliteTrajectoryStore()
    store.open(this.path)
    store.close()
    this.db = new Database(this.path)
    if (options.promptColumns ?? true) {
      const cols = (this.db.query('PRAGMA table_info(step)').all() as { name: string }[]).map((c) => c.name)
      if (!cols.includes('prompt_tag')) this.db.run("ALTER TABLE step ADD COLUMN prompt_tag TEXT NOT NULL DEFAULT ''")
      if (!cols.includes('intent')) this.db.run("ALTER TABLE step ADD COLUMN intent TEXT NOT NULL DEFAULT ''")
    }
    if (options.version !== undefined) this.db.run(`PRAGMA user_version = ${options.version}`)
  }

  add(steps: FxStep[]): this {
    const hasPrompt = (this.db.query('PRAGMA table_info(step)').all() as { name: string }[]).some((c) => c.name === 'prompt_tag')
    const cols = ['id', 'case_name', 'session_id', 'task_id', 'ts', 'stage', 'event_type', 'tool', 'cmd_head', 'cmd_sub', 'outcome',
      'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'duration_ms', 'actor_kind', 'agent_type', 'model',
      'friction_kind', 'failure_mode_id', 'commit_sha', 'src_file', 'src_offset']
    if (hasPrompt) cols.push('prompt_tag', 'intent')
    const insert = this.db.prepare(`INSERT INTO step (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
    const insertFile = this.db.prepare('INSERT OR IGNORE INTO step_file (step_id, path) VALUES (?, ?)')
    this.db.transaction(() => {
      for (const s of steps) {
        const row: (string | number)[] = [s.id, s.case ?? 'demo', s.session ?? 's1', s.task ?? 't1', s.ts, '', s.event ?? 'tool_call', s.tool ?? 'Read',
          s.head ?? '', s.sub ?? '', s.outcome ?? 'ok', s.tin ?? 0, s.tout ?? 0, 0, 0, s.ms ?? 0, 'main', '', '',
          s.friction ?? '', s.mode ?? '', '', '', this.n++]
        if (hasPrompt) row.push(s.tag ?? '', s.intent ?? '')
        insert.run(...row)
        for (const f of s.files ?? []) insertFile.run(s.id, f)
      }
    })()
    return this
  }

  close(): void {
    this.db.close()
  }
}
