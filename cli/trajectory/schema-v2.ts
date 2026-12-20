/** version 2: sessions and tasks; the cursor reset makes the next ingest re-read every log once */
export const SCHEMA_V2: string[] = [
  'CREATE TABLE session (id TEXT PRIMARY KEY, case_name TEXT NOT NULL, project TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER NOT NULL, branch TEXT NOT NULL, title TEXT NOT NULL)',
  `CREATE TABLE task (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, task_id TEXT NOT NULL, case_name TEXT NOT NULL, prompt_head TEXT NOT NULL,
  started INTEGER NOT NULL, ended INTEGER NOT NULL, type_tag TEXT NOT NULL, type_reason TEXT NOT NULL, mode TEXT NOT NULL, outcome TEXT NOT NULL,
  finished INTEGER NOT NULL, steps_to_finish INTEGER NOT NULL, step_count INTEGER NOT NULL, failed_steps INTEGER NOT NULL, commit_count INTEGER NOT NULL,
  edit_count INTEGER NOT NULL, corrections INTEGER NOT NULL, loops INTEGER NOT NULL, rework INTEGER NOT NULL,
  tokens_in INTEGER NOT NULL, tokens_out INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL,
  wall_ms INTEGER NOT NULL, active_ms INTEGER NOT NULL
)`,
  'CREATE INDEX task_session ON task (session_id, started)',
  'CREATE INDEX task_finished ON task (finished, mode, started)',
  'DELETE FROM ingest_cursor',
]
