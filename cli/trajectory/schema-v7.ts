/** version 7: judges and their cached judgments (task 15) */
export const SCHEMA_V7: string[] = [
  `CREATE TABLE judge (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, licence TEXT NOT NULL, runs_where TEXT NOT NULL,
  rubric_version INTEGER NOT NULL, tested_right INTEGER, tested_of INTEGER
)`,
  `CREATE TABLE judgment (
  step_id TEXT NOT NULL, judge_id TEXT NOT NULL, rubric_version INTEGER NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('yes','no','unsure')), reason TEXT NOT NULL, tokens INTEGER NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY (step_id, judge_id, rubric_version)
)`,
  'CREATE INDEX judgment_judge ON judgment (judge_id, rubric_version)',
]
