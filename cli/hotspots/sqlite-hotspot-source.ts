import { PathNormalizer } from './path-normalizer'
import { Database } from 'bun:sqlite'

import { TestStep } from '../trajectory/test-step'
import { EVIDENCE_MAX, type FileTally, type SessionTally, type SignalCount } from './hotspot-types'
import type { HotspotSource } from './hotspot-source'
import { TallyFactory } from './tally-factory'

const MIN_VERSION = 2
const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']
const EDIT_LIST = EDIT_TOOLS.map((t) => `'${t}'`).join(', ')
const FILE_TOKEN = /[\w./-]+\.[A-Za-z0-9]{1,8}/g

interface Q2Row {
  id: string; session_id: string; path: string; tool: string; cmd_head: string; cmd_sub: string
  outcome: string; friction_kind: string; failure_mode_id: string
}
interface Q3Row {
  id: string; session_id: string; task_id: string; tool: string; cmd_head: string; cmd_sub: string
  outcome: string; path: string | null; prompt_tag?: string; intent?: string
}

/** reads the trajectory database (read-only) into per-session, per-file tallies */
export class SqliteHotspotSource implements HotspotSource {
  private readonly db: Database
  private readonly hasPrompt: boolean
  private paths = new PathNormalizer('')

  constructor(dbPath: string) {
    this.db = new Database(dbPath, { readonly: true })
    try {
      const version = (this.db.query('PRAGMA user_version').get() as { user_version: number }).user_version
      if (version < MIN_VERSION) throw new Error('database needs migration: run migrate')
      const cols = (this.db.query('PRAGMA table_info(step)').all() as { name: string }[]).map((c) => c.name)
      this.hasPrompt = cols.includes('prompt_tag') && cols.includes('intent')
    } catch (e) {
      this.db.close()
      throw e
    }
  }

  close(): void {
    this.db.close()
  }

  signalsMissing(): string[] {
    return this.hasPrompt ? [] : ['corrections']
  }

  tallies(caseName: string, sinceTs: number | null): SessionTally[] {
    const sessions = new Map<string, SessionTally>()
    this.paths = new PathNormalizer(caseName)
    const params: (string | number)[] = sinceTs === null ? [caseName] : [caseName, sinceTs]
    const where = `s.case_name = ?${sinceTs === null ? '' : ' AND s.ts >= ?'}`
    this.touches(sessions, where, params)
    this.taskIds(sessions, where, params)
    this.troubleSteps(sessions, where, params)
    this.sequenceSteps(sessions, where, params)
    return [...sessions.values()]
  }

  /** Q1: touches, time, tokens and edit counts per session and path */
  private touches(sessions: Map<string, SessionTally>, where: string, params: (string | number)[]): void {
    const rows = this.db
      .query(
        'SELECT s.session_id AS session_id, f.path AS path, COUNT(*) AS n, SUM(s.duration_ms) AS ms, ' +
        `SUM(s.tokens_in + s.tokens_out) AS tok, SUM(CASE WHEN s.tool IN (${EDIT_LIST}) THEN 1 ELSE 0 END) AS edits ` +
        `FROM step s JOIN step_file f ON f.step_id = s.id WHERE ${where} GROUP BY s.session_id, f.path`,
      )
      .all(...params) as { session_id: string; path: string; n: number; ms: number; tok: number; edits: number }[]
    for (const r of rows) {
      const path = this.paths.norm(r.path)
      if (path === null) continue
      let session = sessions.get(r.session_id)
      if (!session) sessions.set(r.session_id, (session = { sessionId: r.session_id, files: new Map() }))
      const t = TallyFactory.tally()
      t.touches = r.n
      t.ms = r.ms
      t.tokens = r.tok
      t.breakdown.edits.total = r.edits
      t.breakdown.edits.churn = Math.max(0, r.edits - 1)
      const old = session.files.get(path)
      if (old) {
        old.touches += t.touches
        old.ms += t.ms
        old.tokens += t.tokens
        old.breakdown.edits.total += t.breakdown.edits.total
        old.breakdown.edits.churn = Math.max(0, old.breakdown.edits.total - 1)
      } else session.files.set(path, t)
    }
  }

  /** Q1b: distinct non-empty tasks per session and path, for the tasks rule */
  private taskIds(sessions: Map<string, SessionTally>, where: string, params: (string | number)[]): void {
    const rows = this.db
      .query(
        'SELECT DISTINCT s.session_id AS session_id, s.task_id AS task_id, f.path AS path ' +
        `FROM step s JOIN step_file f ON f.step_id = s.id WHERE ${where} AND COALESCE(s.task_id, '') <> ''`,
      )
      .all(...params) as { session_id: string; task_id: string; path: string }[]
    for (const r of rows) {
      const path = this.paths.norm(r.path)
      const t = path === null ? undefined : sessions.get(r.session_id)?.files.get(path)
      if (t) t.taskIds.add(`${r.session_id}\u0000${r.task_id}`)
    }
  }

  /** Q2: steps that are trouble themselves, and reverts */
  private troubleSteps(sessions: Map<string, SessionTally>, where: string, params: (string | number)[]): void {
    const query = this.db.query(
      'SELECT s.id AS id, s.session_id AS session_id, f.path AS path, s.tool AS tool, s.cmd_head AS cmd_head, s.cmd_sub AS cmd_sub, ' +
      's.outcome AS outcome, s.friction_kind AS friction_kind, s.failure_mode_id AS failure_mode_id ' +
      `FROM step s JOIN step_file f ON f.step_id = s.id WHERE ${where} AND (s.failure_mode_id IN ('loop', 'rework') ` +
      "OR s.outcome = 'fail' OR s.friction_kind = 'tool_error' " +
      "OR (s.tool = 'Bash' AND s.cmd_head = 'git' AND s.cmd_sub IN ('revert', 'restore'))) ORDER BY s.ts, s.id",
    )
    for (const r of query.iterate(...params) as IterableIterator<Q2Row>) {
      const path = this.paths.norm(r.path)
      const tally = path === null ? undefined : sessions.get(r.session_id)?.files.get(path)
      if (!tally) continue
      const isTest = TestStep.isTest(r.cmd_head, r.cmd_sub)
      const b = tally.breakdown
      const kinds: SignalCount[] = []
      if (r.failure_mode_id === 'loop') kinds.push(b.loops)
      if (r.failure_mode_id === 'rework') kinds.push(b.rework)
      if (isTest && r.outcome === 'fail') kinds.push(b.failedTests)
      if (!isTest && (r.outcome === 'fail' || r.friction_kind === 'tool_error')) kinds.push(b.toolErrors)
      for (const k of kinds) SqliteHotspotSource.add(k, r.id)
      if (kinds.length > 0) tally.troubleEvents++
      if (r.tool === 'Bash' && r.cmd_head === 'git' && (r.cmd_sub === 'revert' || r.cmd_sub === 'restore')) SqliteHotspotSource.add(b.reverts, r.id)
    }
  }

  /** Q3: edits, tests and corrections in task order: attributed failed tests, test outcome, corrections */
  private sequenceSteps(sessions: Map<string, SessionTally>, where: string, params: (string | number)[]): void {
    const prompt = this.hasPrompt ? ', s.prompt_tag AS prompt_tag, s.intent AS intent' : ''
    const correction = this.hasPrompt ? " OR s.prompt_tag = 'correction'" : ''
    const query = this.db.query(
      'SELECT s.id AS id, s.session_id AS session_id, s.task_id AS task_id, s.tool AS tool, s.cmd_head AS cmd_head, ' +
      `s.cmd_sub AS cmd_sub, s.outcome AS outcome, f.path AS path${prompt} ` +
      'FROM step s LEFT JOIN step_file f ON f.step_id = s.id ' +
      `WHERE ${where} AND (s.tool IN (${EDIT_LIST}) OR ${TestStep.SQL.replace(/cmd_/g, 's.cmd_')}${correction}) ` +
      'ORDER BY s.session_id, s.task_id, s.ts, s.id, f.path',
    )
    let key = ''
    let pending = new Set<string>()
    let group: Q3Row[] = []
    const flush = (): void => {
      if (group.length === 0) return
      const first = group[0]!
      const session = sessions.get(first.session_id)
      if (session) pending = this.handle(session, group, pending)
      group = []
    }
    let lastId = ''
    for (const r of query.iterate(...params) as IterableIterator<Q3Row>) {
      if (r.id !== lastId) flush()
      const k = `${r.session_id}\u0000${r.task_id}`
      if (k !== key) {
        pending = new Set()
        key = k
      }
      lastId = r.id
      group.push(r)
    }
    flush()
  }

  private handle(session: SessionTally, rows: Q3Row[], pending: Set<string>): Set<string> {
    const first = rows[0]!
    const paths = rows.map((r) => (r.path === null ? null : this.paths.norm(r.path))).filter((p): p is string => p !== null)
    if (this.hasPrompt && first.prompt_tag === 'correction') {
      this.credit(session, first)
      return pending
    }
    if (EDIT_TOOLS.includes(first.tool)) {
      for (const p of paths) {
        pending.add(p)
        const t = session.files.get(p)
        if (t) SqliteHotspotSource.pushId(t.breakdown.edits.evidence, first.id)
      }
      return pending
    }
    if (first.outcome !== 'fail' && first.outcome !== 'ok') return pending
    const own = new Set(paths)
    for (const p of pending) {
      const t = session.files.get(p)
      if (!t) continue
      if (first.outcome === 'fail' && !own.has(p)) {
        SqliteHotspotSource.add(t.breakdown.failedTests, first.id)
        t.troubleEvents++
      }
      t.breakdown.testOutcome = { last: first.outcome === 'fail' ? 'fail' : 'pass', evidence: [`step:${first.id}`] }
    }
    return first.outcome === 'ok' ? new Set() : pending
  }

  /** credits a correction to the files of its own session that its text names */
  private credit(session: SessionTally, row: Q3Row): void {
    const tokens = new Set((row.intent ?? '').match(FILE_TOKEN)?.map((t) => t.replace(/^(\.\/)+/, '')) ?? [])
    if (tokens.size === 0) return
    const credited = new Set<string>()
    for (const path of session.files.keys()) {
      const base = path.slice(path.lastIndexOf('/') + 1)
      for (const t of tokens) {
        const hit = t.includes('/') ? path === t || path.endsWith(`/${t}`) : base === t
        if (hit) credited.add(path)
      }
    }
    for (const path of credited) {
      const t = session.files.get(path) as FileTally
      SqliteHotspotSource.add(t.breakdown.corrections, row.id)
      t.troubleEvents++
    }
  }

  private static add(signal: SignalCount, id: string): void {
    signal.count++
    SqliteHotspotSource.pushId(signal.evidence, id)
  }

  private static pushId(evidence: string[], id: string): void {
    if (evidence.length < EVIDENCE_MAX) evidence.push(`step:${id}`)
  }
}
