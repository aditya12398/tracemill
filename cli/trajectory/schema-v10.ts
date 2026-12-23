import type { Database } from 'bun:sqlite'

/** version 10: which harness recorded each session, so the AI check can tell whose company already holds a step.
    Existing sessions start unknown ('') and are marked for a rewrite by the current task rules, which fills it in;
    until then their steps are held back by the privacy gate. Safe to run on a table that already has the column. */
export class SchemaV10 {
  static apply(db: Database): void {
    const cols = (db.query('PRAGMA table_info(session)').all() as { name: string }[]).map((c) => c.name)
    if (!cols.includes('harness')) db.run("ALTER TABLE session ADD COLUMN harness TEXT NOT NULL DEFAULT ''")
    db.run('UPDATE task_rules SET version = 0')
  }
}
