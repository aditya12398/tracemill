import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ForwardMigrator } from './forward-migrator'
import { SCHEMA_V1 } from './schema-v1'
import { SCHEMA_V2 } from './schema-v2'
import { SignalColumns } from './signal-columns'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

let dir = ''
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tm-v3-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

test('a version 2 database migrates: 14 columns and step_content appear, rows and tasks stay, cursors go', () => {
  const path = join(dir, 't.db')
  const db = new Database(path, { create: true })
  for (const sql of [...SCHEMA_V1, ...SCHEMA_V2]) db.run(sql)
  db.run('PRAGMA user_version = 2')
  for (const n of [1, 2, 3]) {
    db.run(
      "INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset) " +
      `VALUES ('s${n}', 'c', 's', 'T-1', ${n}, '', 'tool_call', '', '', '', 'ok', 0, 0, 0, 0, 0, 'main', '', '', '', '', '', 'f', 0)`,
    )
  }
  for (const n of [1, 2]) {
    db.run(
      "INSERT INTO task (id, session_id, task_id, case_name, prompt_head, started, ended, type_tag, type_reason, mode, outcome, finished, steps_to_finish, step_count, failed_steps, commit_count, edit_count, corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write, wall_ms, active_ms) " +
      `VALUES ('s:T-${n}', 's', 'T-${n}', 'c', '', 0, 0, '', '', 'build', 'none', 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)`,
    )
  }
  db.run("INSERT INTO ingest_cursor (file, size, offset, prefix_hash) VALUES ('f', 1, 1, 'h')")
  db.close()

  const store = new SqliteTrajectoryStore()
  try {
    store.open(path)
    expect(store.schemaVersion()).toBe(ForwardMigrator.latest())
    expect(ForwardMigrator.latest()).toBeGreaterThanOrEqual(3)
    expect(store.countSteps()).toBe(3)
    expect(store.countTasks()).toBe(2)
    expect(store.cursor('f')).toBeNull()
    expect(store.stepsBySession('s').every((r) => r.signals === undefined)).toBe(true)
  } finally { store.close() }

  const check = new Database(path, { readonly: true })
  const columns = (check.query("PRAGMA table_info('step')").all() as { name: string }[]).map((c) => c.name)
  const tables = (check.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name)
  check.close()
  for (const name of SignalColumns.NAMES) expect(columns).toContain(name)
  expect(SignalColumns.NAMES.length).toBe(14)
  expect(tables).toContain('step_content')
})
