import { Database } from 'bun:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'

export interface SeedStep {
  id: string; project: string; session: string; task?: string; ts: number; tool?: string; head?: string; sub?: string
  outcome?: string; mode?: string; files?: string[]; offset?: number; tokensIn?: number; tokensOut?: number; friction?: string
}

/** a real migrated trajectory database on a temp file, with three projects and four sessions */
export class SeededDb {
  private constructor(readonly dir: string, readonly path: string, readonly db: Database) {}

  static async create(): Promise<SeededDb> {
    const dir = await mkdtemp(join(tmpdir(), 'tm-q-'))
    const path = join(dir, 'trajectories.db')
    const s = new SqliteTrajectoryStore()
    s.open(path)
    s.close()
    return new SeededDb(dir, path, new Database(path))
  }

  /** 3 projects, 4 sessions, 12 steps; modes loop and tool_error set on some */
  static async standard(): Promise<SeededDb> {
    const d = await SeededDb.create()
    const plan: [string, string][] = [['s1', 'alpha'], ['s2', 'alpha'], ['s3', 'beta'], ['s4', 'gamma']]
    for (const [s, p] of plan) d.session(s, p)
    let n = 0
    for (const [s, p] of plan) {
      for (let i = 0; i < 3; i++) {
        n++
        d.step({
          id: `st${n}`, project: p, session: s, task: 't1', ts: 1_700_000_000_000 + n * 1000, offset: n * 100,
          tool: i === 0 ? 'Edit' : 'Bash', head: i === 0 ? '' : 'bun', sub: i === 0 ? '' : 'test',
          outcome: i === 2 ? 'fail' : 'ok', mode: n % 4 === 0 ? 'loop' : n % 5 === 0 ? 'tool_error' : '',
          files: [i === 0 ? 'src/a.ts' : 'src/b.ts'],
        })
      }
    }
    return d
  }

  session(id: string, project: string): void {
    this.db.query('INSERT OR IGNORE INTO session (id, case_name, project, started, ended, branch, title) VALUES (?, ?, ?, 0, 0, ?, ?)').run(id, project, project, '', '')
  }

  step(s: SeedStep): void {
    this.db.query(`INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write,
      duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset)
      VALUES (?, ?, ?, ?, ?, 'build', 'tool_call', ?, ?, ?, ?, ?, ?, 0, 0, 5, 'main', '', '', ?, ?, '', ?, ?)`).run(
      s.id, s.project, s.session, s.task ?? 't1', s.ts, s.tool ?? 'Bash', s.head ?? '', s.sub ?? '', s.outcome ?? 'ok', s.tokensIn ?? 10, s.tokensOut ?? 5,
      s.friction ?? '', s.mode ?? '', `/events/${s.project}/${s.session}.jsonl`, s.offset ?? 0)
    for (const p of s.files ?? []) this.db.query('INSERT OR IGNORE INTO step_file (step_id, path) VALUES (?, ?)').run(s.id, p)
  }

  /** a task row so prompt_head can be read (id is `<session>/<task>`) */
  task(session: string, task: string, project: string, prompt: string): void {
    this.db.query(`INSERT INTO task (id, session_id, task_id, case_name, prompt_head, started, ended, type_tag, type_reason, mode, outcome, finished, steps_to_finish,
      step_count, failed_steps, commit_count, edit_count, corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write, wall_ms, active_ms)
      VALUES (?, ?, ?, ?, ?, 1000, 2000, 'feature', '', 'Build features', 'committed', 1, 0, 3, 0, 0, 0, 0, 0, 0, 10, 5, 0, 0, 0, 1000)`).run(`${session}/${task}`, session, task, project, prompt)
  }

  async close(): Promise<void> {
    this.db.close()
    await rm(this.dir, { recursive: true, force: true })
  }
}
