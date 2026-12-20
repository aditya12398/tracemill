import type { Database } from 'bun:sqlite'

import type { McpServerCount, SignalCounts, SignalKind, SignalQueries, SignalScope } from './signal-queries'
import { StepReader } from './step-reader'
import type { StepRow } from './step-row'
import type { StepContent } from './step-signals'

const LIMIT_MIN = 1
const LIMIT_MAX = 1000
const SAMPLE_MULTIPLIER = 2654435761
const SAMPLE_MODULUS = 1000003

const KIND_WHERE: Record<SignalKind, string> = {
  permission: "perm_answer <> ''",
  permission_denied: "perm_answer = 'deny'",
  hook: "hook_decision <> ''",
  mcp: "mcp_server <> ''",
  cache_hit: 'cache_hit = 1',
  delay: 'response_delay_ms > 0',
  interruption: 'interrupted = 1',
  test_report: "test_framework <> ''",
  thinking: 'thinking_chars > 0',
}

const COUNTS_SQL = `SELECT
  COUNT(*) AS steps,
  COALESCE(SUM(CASE WHEN perm_answer <> '' THEN 1 ELSE 0 END), 0) AS permission_prompts,
  COALESCE(SUM(CASE WHEN perm_answer = 'allow' THEN 1 ELSE 0 END), 0) AS permission_allowed,
  COALESCE(SUM(CASE WHEN perm_answer = 'deny' THEN 1 ELSE 0 END), 0) AS permission_denied,
  COALESCE(SUM(CASE WHEN perm_answer = 'unknown' THEN 1 ELSE 0 END), 0) AS permission_unknown,
  COALESCE(SUM(CASE WHEN perm_answer <> '' THEN perm_delay_ms ELSE 0 END), 0) AS permission_delay_ms_total,
  COALESCE(MAX(CASE WHEN perm_answer <> '' THEN perm_delay_ms ELSE 0 END), 0) AS permission_delay_ms_max,
  COALESCE(SUM(CASE WHEN hook_decision <> '' THEN 1 ELSE 0 END), 0) AS hook_decisions,
  COALESCE(SUM(CASE WHEN hook_decision = 'ask' THEN 1 ELSE 0 END), 0) AS hook_asks,
  COALESCE(SUM(CASE WHEN hook_decision = 'deny' THEN 1 ELSE 0 END), 0) AS hook_denies,
  COALESCE(SUM(CASE WHEN mcp_server <> '' THEN 1 ELSE 0 END), 0) AS mcp_calls,
  COALESCE(SUM(CASE WHEN mcp_server <> '' AND outcome = 'fail' THEN 1 ELSE 0 END), 0) AS mcp_failed,
  COALESCE(SUM(CASE WHEN cache_hit = 1 THEN 1 ELSE 0 END), 0) AS cache_hit_steps,
  COALESCE(SUM(CASE WHEN cache_hit = 2 THEN 1 ELSE 0 END), 0) AS cache_miss_steps,
  COALESCE(SUM(CASE WHEN event_type = 'user_prompt' AND response_delay_ms > 0 THEN 1 ELSE 0 END), 0) AS prompts_with_delay,
  COALESCE(SUM(CASE WHEN event_type = 'user_prompt' AND response_delay_ms > 0 THEN response_delay_ms ELSE 0 END), 0) AS response_delay_ms_total,
  COALESCE(MAX(CASE WHEN event_type = 'user_prompt' AND response_delay_ms > 0 THEN response_delay_ms ELSE 0 END), 0) AS response_delay_ms_max,
  COALESCE(SUM(CASE WHEN interrupted = 1 THEN 1 ELSE 0 END), 0) AS interruptions,
  COALESCE(SUM(CASE WHEN test_framework <> '' THEN 1 ELSE 0 END), 0) AS test_reports,
  COALESCE(SUM(CASE WHEN test_framework <> '' THEN tests_passed ELSE 0 END), 0) AS tests_passed,
  COALESCE(SUM(CASE WHEN test_framework <> '' THEN tests_failed ELSE 0 END), 0) AS tests_failed,
  COALESCE(SUM(CASE WHEN thinking_chars > 0 THEN 1 ELSE 0 END), 0) AS thinking_steps,
  COALESCE(SUM(CASE WHEN thinking_chars > 0 THEN thinking_chars ELSE 0 END), 0) AS thinking_chars
FROM step`

/** the SQL of SignalQueries and of the sample draw */
export class SignalSql implements SignalQueries {
  private readonly reader: StepReader

  constructor(private readonly db: Database) {
    this.reader = new StepReader(db)
  }

  signalCounts(scope: SignalScope = {}): SignalCounts {
    const { where, params } = SignalSql.scope(scope)
    return this.db.query(`${COUNTS_SQL} WHERE 1 = 1${where}`).get(...params) as SignalCounts
  }

  mcpByServer(scope: SignalScope = {}): McpServerCount[] {
    const { where, params } = SignalSql.scope(scope)
    return this.db
      .query(
        "SELECT mcp_server AS server, COUNT(*) AS calls, SUM(CASE WHEN outcome = 'fail' THEN 1 ELSE 0 END) AS failed " +
        `FROM step WHERE mcp_server <> ''${where} GROUP BY mcp_server ORDER BY calls DESC, server`,
      )
      .all(...params) as McpServerCount[]
  }

  stepsBySignal(kind: SignalKind, limit: number, scope: SignalScope = {}): StepRow[] {
    const { where, params } = SignalSql.scope(scope)
    const rows = this.db
      .query(`SELECT * FROM step WHERE ${KIND_WHERE[kind]}${where} ORDER BY ts DESC, id LIMIT ?`)
      .all(...params, SignalSql.clamp(limit, LIMIT_MAX)) as Record<string, unknown>[]
    return this.reader.rows(rows)
  }

  stepContent(stepId: string): StepContent[] {
    return this.db.query('SELECT kind, text FROM step_content WHERE step_id = ? ORDER BY kind').all(stepId) as StepContent[]
  }

  sampleSteps(count: number, seed: number): StepRow[] {
    const rows = this.db
      .query(
        'SELECT * FROM step WHERE id IN (SELECT id FROM step ORDER BY ((rowid * ? + ?) % ?), id LIMIT ?) ' +
        'ORDER BY ((rowid * ? + ?) % ?), id',
      )
      .all(
        SAMPLE_MULTIPLIER, Math.trunc(seed), SAMPLE_MODULUS, SignalSql.clamp(count, LIMIT_MAX),
        SAMPLE_MULTIPLIER, Math.trunc(seed), SAMPLE_MODULUS,
      ) as Record<string, unknown>[]
    return this.reader.rows(rows)
  }

  private static clamp(n: number, max: number): number {
    return Math.min(max, Math.max(LIMIT_MIN, Number.isFinite(n) ? Math.trunc(n) : LIMIT_MIN))
  }

  private static scope(s: SignalScope): { where: string; params: (string | number)[] } {
    const parts: string[] = []
    const params: (string | number)[] = []
    if (s.sessionId !== undefined) { parts.push('session_id = ?'); params.push(s.sessionId) }
    if (s.taskId !== undefined && s.sessionId !== undefined) { parts.push('task_id = ?'); params.push(s.taskId) }
    if (s.caseName !== undefined) { parts.push('case_name = ?'); params.push(s.caseName) }
    if (s.sinceTs !== undefined) { parts.push('ts >= ?'); params.push(s.sinceTs) }
    return { where: parts.map((p) => ` AND ${p}`).join(''), params }
  }
}
