import { Database } from 'bun:sqlite'

import type { JudgeJob } from './judge-runner'
import { JudgeText } from './judge-text'

const MAX = 200
const PER_TASK = 8

interface Row { harness: string; type_tag: string; n: number; bad: number; id: string; session_id: string; task_id: string; stage: string; tool: string; cmd_head: string; cmd_sub: string; outcome: string }

/** the steps the AI check reads for a report: the newest few of each task, newest tasks first */
export class ProjectJudgeJobs {
  constructor(private readonly dbPath: string) {}

  jobs(caseName: string): JudgeJob[] {
    const db = new Database(this.dbPath, { readonly: true })
    try {
      const hasHead = (db.query('PRAGMA table_info(task)').all() as { name: string }[]).some((c) => c.name === 'prompt_head')
      const hasHarness = (db.query('PRAGMA table_info(session)').all() as { name: string }[]).some((c) => c.name === 'harness')
      // an unknown harness ('') is held back by the privacy gate until the session is written again
      const harness = hasHarness ? "COALESCE(ss.harness, '')" : "''"
      const rows = db.query(
        `SELECT ${harness} AS harness, s.id, s.session_id,` +
        " s.task_id, s.stage, s.tool, s.cmd_head, s.cmd_sub, s.outcome, " +
        "COALESCE(t.type_tag, '') AS type_tag, COALESCE(t.step_count, 0) AS n, COALESCE(t.failed_steps, 0) AS bad " +
        "FROM step s LEFT JOIN task t ON t.session_id = s.session_id AND t.task_id = s.task_id " +
        (hasHarness ? 'LEFT JOIN session ss ON ss.id = s.session_id ' : '') +
        "WHERE s.case_name = ? AND s.tool <> '' ORDER BY s.ts DESC",
      ).all(caseName) as Row[]
      const taken = new Map<string, number>()
      const out: JudgeJob[] = []
      for (const r of rows) {
        const key = `${r.session_id}/${r.task_id}`
        const n = taken.get(key) ?? 0
        if (n >= PER_TASK) continue
        taken.set(key, n + 1)
        const files = (db.query('SELECT path FROM step_file WHERE step_id = ? ORDER BY path LIMIT 10').all(r.id) as { path: string }[]).map((f) => JudgeText.clean(f.path, MAX))
        const head = hasHead
          ? (db.query('SELECT prompt_head FROM task WHERE session_id = ? AND task_id = ?').get(r.session_id, r.task_id) as { prompt_head: string } | null)?.prompt_head ?? ''
          : ''
        out.push({
          goal: JudgeText.clean(head !== '' ? head : `Work on ${caseName}`, MAX),
          harness: r.harness,
          step: {
            id: r.id, stage: JudgeText.clean(r.stage, MAX), tool: JudgeText.clean(r.tool, MAX), cmd_head: JudgeText.clean(r.cmd_head, MAX),
            cmd_sub: JudgeText.clean(r.cmd_sub, MAX), outcome: r.outcome === 'ok' || r.outcome === 'fail' ? r.outcome : 'unknown', files,
            context: { taskType: r.type_tag, stepsInTask: r.n, failedInTask: r.bad },
          },
        })
      }
      return out
    } finally {
      db.close()
    }
  }
}
