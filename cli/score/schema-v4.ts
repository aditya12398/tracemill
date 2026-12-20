/** version 4: one stored score per scope, mode, curve version and judge */
export const SCHEMA_V4: string[] = [
  `CREATE TABLE score (
  scope TEXT NOT NULL, scope_id TEXT NOT NULL, mode TEXT NOT NULL,
  composite REAL, grade TEXT, axes_json TEXT NOT NULL, flags_json TEXT NOT NULL, weakest TEXT,
  curve_version TEXT NOT NULL, judge_id TEXT NOT NULL, confidence TEXT NOT NULL, computed_at INTEGER NOT NULL,
  PRIMARY KEY (scope, scope_id, mode, curve_version, judge_id)
)`,
  'CREATE INDEX score_lookup ON score (scope, scope_id, mode, computed_at)',
]
