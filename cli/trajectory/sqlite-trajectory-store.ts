import { Database } from 'bun:sqlite'
import { chmodSync, closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { dirname } from 'node:path'

import { ForwardMigrator } from './forward-migrator'
import { SessionTaskSql } from './session-task-sql'
import type { SessionRow } from './session-row'
import type { IngestCursor, StepRow } from './step-row'
import type { FinishedTask, TaskFilter } from './task-history'
import type { TaskRow } from './task-row'
import type { TrajectoryStore } from './trajectory-store'

/** the database holds prompts and commands: for its owner only */
const DIR_MODE = 0o700
const FILE_MODE = 0o600
const MAX_FILES = 10
const NOT_OPEN = 'store is not open'

/** columns of the step table, in StepRow order (files live in step_file) */
const STEP_COLUMNS = [
  'id', 'case_name', 'session_id', 'task_id', 'ts', 'stage', 'event_type', 'tool',
  'cmd_head', 'cmd_sub', 'outcome', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write',
  'duration_ms', 'actor_kind', 'agent_type', 'model', 'friction_kind', 'failure_mode_id',
  'commit_sha', 'src_file', 'src_offset',
]
/** columns that keep their first value (outcome has its own rule) */
const KEEP_FIRST = new Set(['id', 'ts', 'src_file', 'src_offset', 'outcome'])

/** the upsert: an empty or zero value is filled by a later one, an existing value is kept */
const UPSERT_SQL =
  `INSERT INTO step (${STEP_COLUMNS.join(', ')}) VALUES (${STEP_COLUMNS.map((c) => `@${c}`).join(', ')}) ` +
  'ON CONFLICT(id) DO UPDATE SET ' +
  STEP_COLUMNS.filter((c) => !KEEP_FIRST.has(c))
    .map((c) => `${c} = CASE WHEN step.${c} IN ('', 0) THEN excluded.${c} ELSE step.${c} END`)
    .concat("outcome = CASE WHEN step.outcome = 'unknown' THEN excluded.outcome ELSE step.outcome END")
    .join(', ')

/** SQLite trajectory store: steps, their files and ingest cursors */
export class SqliteTrajectoryStore implements TrajectoryStore {
  private db: Database | null = null
  private tasks: SessionTaskSql | null = null

  open(path: string, options: { readonly?: boolean } = {}): void {
    try {
      if (options.readonly) {
        this.db = new Database(path, { readonly: true })
        this.tasks = new SessionTaskSql(this.db)
        if (this.schemaVersion() < ForwardMigrator.latest()) {
          throw new Error('database needs migration: run migrate')
        }
        return
      }
      mkdirSync(dirname(path), { recursive: true, mode: DIR_MODE })
      if (!existsSync(path)) closeSync(openSync(path, 'a', FILE_MODE))
      this.db = new Database(path, { create: true })
      this.tasks = new SessionTaskSql(this.db)
      // migrate before switching to WAL: a newer database must stay byte-for-byte unchanged
      new ForwardMigrator().migrate(this.db)
      this.db.run('PRAGMA journal_mode = WAL')
      this.db.run('PRAGMA synchronous = NORMAL')
      for (const file of [path, `${path}-wal`, `${path}-shm`]) {
        if (existsSync(file)) chmodSync(file, FILE_MODE)
      }
    } catch (e) {
      this.close()
      throw new Error(`trajectory store: ${(e as Error).message}`)
    }
  }

  close(): void {
    this.db?.close()
    this.db = null
    this.tasks = null
  }

  schemaVersion(): number {
    return (this.conn().query('PRAGMA user_version').get() as { user_version: number }).user_version
  }

  transaction<T>(work: () => T): T {
    return this.conn().transaction(work)()
  }

  upsertSteps(rows: StepRow[]): void {
    if (rows.length === 0) return
    const db = this.conn()
    const insert = db.prepare(UPSERT_SQL)
    const insertFile = db.prepare('INSERT OR IGNORE INTO step_file (step_id, path) VALUES (?, ?)')
    db.transaction(() => {
      for (const row of rows) {
        insert.run(Object.fromEntries(STEP_COLUMNS.map((c) => [`@${c}`, row[c as keyof StepRow]])))
        for (const path of row.files.slice(0, MAX_FILES)) insertFile.run(row.id, path)
      }
    })()
  }

  countSteps(): number {
    return (this.conn().query('SELECT COUNT(*) AS n FROM step').get() as { n: number }).n
  }

  countSessions(): number {
    return (this.conn().query('SELECT COUNT(DISTINCT session_id) AS n FROM step').get() as { n: number }).n
  }

  stepIds(): string[] {
    return (this.conn().query('SELECT id FROM step ORDER BY id').all() as { id: string }[]).map((r) => r.id)
  }

  stepsBySession(sessionId: string): StepRow[] {
    return this.withFiles(
      this.conn().query('SELECT * FROM step WHERE session_id = ? ORDER BY ts ASC').all(sessionId) as Record<string, unknown>[],
    )
  }

  stepsByFile(path: string, limit: number): StepRow[] {
    return this.withFiles(
      this.conn()
        .query('SELECT step.* FROM step JOIN step_file ON step_file.step_id = step.id WHERE step_file.path = ? ORDER BY step.ts DESC LIMIT ?')
        .all(path, limit) as Record<string, unknown>[],
    )
  }

  stepsByMode(failureModeId: string, limit: number): StepRow[] {
    return this.withFiles(
      this.conn()
        .query('SELECT * FROM step WHERE failure_mode_id = ? ORDER BY ts DESC LIMIT ?')
        .all(failureModeId, limit) as Record<string, unknown>[],
    )
  }

  cursor(file: string): IngestCursor | null {
    return (this.conn().query('SELECT file, size, offset, prefix_hash FROM ingest_cursor WHERE file = ?').get(file) as IngestCursor | null) ?? null
  }

  setCursor(cursor: IngestCursor): void {
    this.conn()
      .query(
        'INSERT INTO ingest_cursor (file, size, offset, prefix_hash) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(file) DO UPDATE SET size = excluded.size, offset = excluded.offset, prefix_hash = excluded.prefix_hash',
      )
      .run(cursor.file, cursor.size, cursor.offset, cursor.prefix_hash)
  }

  deleteCursors(): void {
    this.conn().run('DELETE FROM ingest_cursor')
  }

  replaceSessionTasks(session: SessionRow, tasks: TaskRow[]): void { this.sql().replaceSessionTasks(session, tasks) }
  sessionRow(id: string): SessionRow | null { return this.sql().sessionRow(id) }
  tasksOfSession(sessionId: string): TaskRow[] { return this.sql().tasksOfSession(sessionId) }
  countTasks(): number { return this.sql().countTasks() }
  unindexedSessions(): { case_name: string; session_id: string }[] { return this.sql().unindexedSessions() }
  finishedTasks(filter?: TaskFilter): FinishedTask[] { return this.sql().finishedTasks(filter) }
  countFinished(filter?: TaskFilter): number { return this.sql().countFinished(filter) }

  private sql(): SessionTaskSql {
    if (!this.tasks) throw new Error(NOT_OPEN)
    return this.tasks
  }

  private conn(): Database {
    if (!this.db) throw new Error(NOT_OPEN)
    return this.db
  }

  /** attaches each step's files (insertion order) to rows read from the step table */
  private withFiles(rows: Record<string, unknown>[]): StepRow[] {
    const files = this.conn().query('SELECT path FROM step_file WHERE step_id = ? ORDER BY rowid')
    return rows.map((r) => ({
      ...(r as unknown as StepRow),
      files: (files.all(r.id as string) as { path: string }[]).map((f) => f.path),
    }))
  }
}
