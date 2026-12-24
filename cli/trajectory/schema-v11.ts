import type { Database } from 'bun:sqlite'

/** version 11: the judge's answer per task, and each judge's test on the tasks the user marked.
    Only adds: every row there was stays as it was. Safe to run on a file that already has it. */
export class SchemaV11 {
  static apply(db: Database): void {
    db.run(`CREATE TABLE IF NOT EXISTS task_judgment (
  session_id TEXT NOT NULL, task_id TEXT NOT NULL, judge_id TEXT NOT NULL, rubric_version INTEGER NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('done','not_done','unsure')), evidence_step_id TEXT,
  reason TEXT NOT NULL, tokens INTEGER NOT NULL, step_count INTEGER NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY (session_id, task_id, judge_id, rubric_version),
  CHECK (verdict = 'unsure' OR evidence_step_id IS NOT NULL)
)`)
    db.run('CREATE INDEX IF NOT EXISTS task_judgment_judge ON task_judgment (judge_id, rubric_version)')
    db.run('CREATE INDEX IF NOT EXISTS task_judgment_evidence ON task_judgment (evidence_step_id)')
    const cols = new Set((db.query('PRAGMA table_info(judge)').all() as { name: string }[]).map((c) => c.name))
    for (const name of ['task_tested_right', 'task_tested_of', 'task_tested_few', 'task_rubric_version']) {
      if (!cols.has(name)) db.run(`ALTER TABLE judge ADD COLUMN ${name} INTEGER`)
    }
  }
}
