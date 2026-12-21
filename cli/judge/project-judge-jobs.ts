import { Database } from 'bun:sqlite'

import type { JudgeJob } from './judge-runner'
import { JudgeText } from './judge-text'

const MAX = 200
const PER_TASK = 5

interface Row { id: string; session_id: string; task_id: string; stage: string; tool: string; cmd_head: string; cmd_sub: string; outcome: string }

/** the steps the AI check reads for a report: the newest few of each task, newest tasks first */
export class ProjectJudgeJobs {
  constructor(private readonly dbPath: string) {}

  jobs(caseName: string): JudgeJob[] {
    const db = new Database(this.dbPath, { readonly: true })
    try {
      const hasHead = (db.query('PRAGMA table_info(task)').all() as { name: string }[]).some((c) => c.name === 'prompt_head')
      const rows = db.query(
        "SELECT id, session_id, task_id, stage, tool, cmd_head, cmd_sub, outcome FROM step WHERE case_name = ? AND tool <> '' ORDER BY ts DESC",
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
          step: {
            id: r.id, stage: JudgeText.clean(r.stage, MAX), tool: JudgeText.clean(r.tool, MAX), cmd_head: JudgeText.clean(r.cmd_head, MAX),
            cmd_sub: JudgeText.clean(r.cmd_sub, MAX), outcome: r.outcome === 'ok' || r.outcome === 'fail' ? r.outcome : 'unknown', files,
          },
        })
      }
      return out
    } finally {
      db.close()
    }
  }
}
