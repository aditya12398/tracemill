/** version 9: spend is no longer a failure mode; clear the old cost marks (the tasks stay in the spend list).
    task_rules: by which version of the task rules a session's tasks were written; no row means that steps came in since */
export const SCHEMA_V9: string[] = [
  "UPDATE step SET failure_mode_id = '' WHERE failure_mode_id = 'cost'",
  'CREATE TABLE IF NOT EXISTS task_rules (session_id TEXT PRIMARY KEY, version INTEGER NOT NULL)',
  'INSERT OR IGNORE INTO task_rules (session_id, version) SELECT id, 0 FROM session',
]
