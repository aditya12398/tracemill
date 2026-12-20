/** schema version 1 of the trajectory store: the statements of one version, applied in order */
export const SCHEMA_V1: string[] = [
  `CREATE TABLE step (
  id TEXT PRIMARY KEY, case_name TEXT NOT NULL, session_id TEXT NOT NULL, task_id TEXT NOT NULL,
  ts INTEGER NOT NULL, stage TEXT NOT NULL, event_type TEXT NOT NULL, tool TEXT NOT NULL,
  cmd_head TEXT NOT NULL, cmd_sub TEXT NOT NULL, outcome TEXT NOT NULL,
  tokens_in INTEGER NOT NULL, tokens_out INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL, actor_kind TEXT NOT NULL, agent_type TEXT NOT NULL, model TEXT NOT NULL,
  friction_kind TEXT NOT NULL, failure_mode_id TEXT NOT NULL, commit_sha TEXT NOT NULL,
  src_file TEXT NOT NULL, src_offset INTEGER NOT NULL
)`,
  `CREATE TABLE step_file (step_id TEXT NOT NULL, path TEXT NOT NULL, PRIMARY KEY (step_id, path))`,
  `CREATE TABLE ingest_cursor (file TEXT PRIMARY KEY, size INTEGER NOT NULL, offset INTEGER NOT NULL, prefix_hash TEXT NOT NULL)`,
  `CREATE INDEX step_session ON step (session_id, ts)`,
  `CREATE INDEX step_case ON step (case_name, ts)`,
  `CREATE INDEX step_mode ON step (failure_mode_id, ts) WHERE failure_mode_id <> ''`,
  `CREATE INDEX step_file_path ON step_file (path, step_id)`,
]
