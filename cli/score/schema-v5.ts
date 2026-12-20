/** version 5: the anchors of each own-history curve version */
export const SCHEMA_V5: string[] = [
  `CREATE TABLE reference_curve (
  version TEXT NOT NULL, axis TEXT NOT NULL, mode TEXT NOT NULL,
  p10 REAL NOT NULL, p50 REAL NOT NULL, p90 REAL NOT NULL, n INTEGER NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY (version, axis, mode)
)`,
]
