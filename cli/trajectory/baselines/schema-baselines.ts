/** baselines: derived tables, rebuilt whole on each run; no cursor is touched */
export const SCHEMA_BASELINES: string[] = [
  `CREATE TABLE baseline_task (
  task_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, case_name TEXT NOT NULL, type_tag TEXT NOT NULL, mode TEXT NOT NULL, outcome TEXT NOT NULL, finished INTEGER NOT NULL,
  corrections INTEGER NOT NULL, loops INTEGER NOT NULL, rework INTEGER NOT NULL, mistakes INTEGER NOT NULL,
  correction_conf TEXT NOT NULL, loop_conf TEXT NOT NULL, rework_conf TEXT NOT NULL, first5_count INTEGER NOT NULL,
  wall_ms INTEGER NOT NULL, active_ms INTEGER NOT NULL, tokens_in INTEGER NOT NULL, tokens_out INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL,
  failure_modes TEXT NOT NULL
)`,
  'CREATE TABLE baseline_evidence (task_id TEXT NOT NULL, measure TEXT NOT NULL, pos INTEGER NOT NULL, step_id TEXT NOT NULL, src_file TEXT NOT NULL, src_offset INTEGER NOT NULL, PRIMARY KEY (task_id, measure, pos))',
  'CREATE TABLE baseline_first_step (task_id TEXT NOT NULL, pos INTEGER NOT NULL, step_id TEXT NOT NULL, activity_group TEXT NOT NULL, activity_step TEXT NOT NULL, tool TEXT NOT NULL, outcome TEXT NOT NULL, files INTEGER NOT NULL, src_file TEXT NOT NULL, src_offset INTEGER NOT NULL, PRIMARY KEY (task_id, pos))',
  'CREATE TABLE baseline_type (type_tag TEXT PRIMARY KEY, tasks INTEGER NOT NULL, finished_tasks INTEGER NOT NULL, wall_ms_total INTEGER NOT NULL, wall_ms_median INTEGER NOT NULL, active_ms_total INTEGER NOT NULL, active_ms_median INTEGER NOT NULL, tokens_total INTEGER NOT NULL, tokens_median INTEGER NOT NULL)',
  'CREATE TABLE baseline_file (case_name TEXT NOT NULL, path TEXT NOT NULL, touches INTEGER NOT NULL, agent_ms INTEGER NOT NULL, subagent_ms INTEGER NOT NULL, union_ms INTEGER NOT NULL, PRIMARY KEY (case_name, path))',
  'CREATE TABLE baseline_file_evidence (case_name TEXT NOT NULL, path TEXT NOT NULL, pos INTEGER NOT NULL, step_id TEXT NOT NULL, src_file TEXT NOT NULL, src_offset INTEGER NOT NULL, duration_ms INTEGER NOT NULL, PRIMARY KEY (case_name, path, pos))',
  'CREATE TABLE baseline_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE INDEX baseline_task_type ON baseline_task (type_tag, mode)',
  'CREATE INDEX baseline_file_time ON baseline_file (agent_ms DESC)',
]
