import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ForwardMigrator } from './forward-migrator'
import { SCHEMA_V1 } from './schema-v1'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'

let dir = ''
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tm-v2-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

test('a version 1 database migrates: tables appear, steps stay, cursors go', () => {
  const path = join(dir, 't.db')
  const db = new Database(path, { create: true })
  for (const sql of SCHEMA_V1) db.run(sql)
  db.run('PRAGMA user_version = 1')
  for (const n of [1, 2, 3]) {
    db.run(
      "INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset) " +
      `VALUES ('s${n}', 'c', 's', 'T-1', ${n}, '', 'tool_call', '', '', '', 'ok', 0, 0, 0, 0, 0, 'main', '', '', '', '', '', 'f', 0)`,
    )
  }
  db.run("INSERT INTO ingest_cursor (file, size, offset, prefix_hash) VALUES ('f', 1, 1, 'h')")
  db.close()

  const store = new SqliteTrajectoryStore()
  try {
    store.open(path)
    expect(store.schemaVersion()).toBe(ForwardMigrator.latest())
    expect(ForwardMigrator.latest()).toBeGreaterThanOrEqual(2)
    expect(store.countSteps()).toBe(3)
    expect(store.cursor('f')).toBeNull()
  } finally { store.close() }

  const check = new Database(path, { readonly: true })
  const names = (check.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name)
  check.close()
  expect(names).toContain('session')
  expect(names).toContain('task')
})
