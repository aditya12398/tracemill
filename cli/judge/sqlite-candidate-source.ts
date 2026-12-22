import { Database } from 'bun:sqlite'
import { existsSync } from 'node:fs'

import type { Candidate, CandidateSource } from './candidate-source'
import { JudgeText } from './judge-text'

interface StepRowLite { id: string; case_name: string; session_id: string; task_id: string; stage: string; tool: string; cmd_head: string; cmd_sub: string; outcome: string; failure_mode_id: string }
const PER_SESSION = 2
const POOL = 400
const MAX = 200

/** random real steps from the trajectory database, opened read-only; flagged and unflagged steps alternate, so the marked sample is half and half */
export class SqliteCandidateSource implements CandidateSource {
  constructor(private readonly dbPath: string) {}

  candidates(exclude: Set<string>, count: number): Candidate[] {
    if (!existsSync(this.dbPath)) throw new Error('no trajectory database yet: run migrate first')
    const db = new Database(this.dbPath, { readonly: true })
    try {
      const hasHead = (db.query('PRAGMA table_info(task)').all() as { name: string }[]).some((c) => c.name === 'prompt_head')
      const rows = db.query(
        "SELECT id, case_name, session_id, task_id, stage, tool, cmd_head, cmd_sub, outcome, failure_mode_id FROM step WHERE tool <> '' ORDER BY random() LIMIT ?",
      ).all(POOL) as StepRowLite[]
      const perSession = new Map<string, number>()
      const out: Candidate[] = []
      const sides = [rows.filter((r) => r.failure_mode_id !== ''), rows.filter((r) => r.failure_mode_id === '')]
      const pos = [0, 0]
      const eligible = (r: StepRowLite): boolean => !exclude.has(r.id) && (perSession.get(r.session_id) ?? 0) < PER_SESSION
      let turn = 0
      while (out.length < count) {
        let side = -1
        let r: StepRowLite | undefined
        for (const s of [turn, 1 - turn]) {
          while (pos[s] < sides[s].length && !eligible(sides[s][pos[s]])) pos[s]++
          if (pos[s] < sides[s].length) { side = s; r = sides[s][pos[s]++]; break }
        }
        if (r === undefined) break
        turn = 1 - side
        perSession.set(r.session_id, (perSession.get(r.session_id) ?? 0) + 1)
        const files = (db.query('SELECT path FROM step_file WHERE step_id = ? ORDER BY path LIMIT 10').all(r.id) as { path: string }[]).map((f) => JudgeText.clean(f.path, MAX))
        let head = ''
        if (hasHead) {
          const t = db.query('SELECT prompt_head FROM task WHERE session_id = ? AND task_id = ?').get(r.session_id, r.task_id) as { prompt_head: string } | null
          head = JudgeText.clean(t?.prompt_head ?? '', MAX)
        }
        const project = JudgeText.clean(r.case_name, MAX)
        out.push({
          project, prompt_head: head, goal: head !== '' ? head : JudgeText.clean(`Work on ${r.case_name}`, MAX),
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
