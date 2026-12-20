import { Database } from 'bun:sqlite'
import { afterEach, describe, expect, test } from 'bun:test'

import { CaseEraser } from './case-eraser'
import { ForwardMigrator } from '../trajectory/forward-migrator'

const dbs: Database[] = []
function makeDb(): Database {
  const db = new Database(':memory:')
  new ForwardMigrator().migrate(db)
  dbs.push(db)
  return db
}

afterEach(() => {
  for (const db of dbs.splice(0)) db.close()
})

function seedCase(db: Database, caseName: string, sessionId: string, stepId: string, taskId: string, eventRoot: string): void {
  db.run(
    `INSERT INTO step (
      id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub,
      outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind,
      agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset
    ) VALUES (?, ?, ?, ?, 1000, 'build', 'tool_call', 'Bash', 'bun', 'test', 'ok', 1, 2, 0, 0, 10, 'main', '', 'sonnet', '', '', '', ?, 0)`,
    [stepId, caseName, sessionId, taskId, `${eventRoot}/${caseName}/s.jsonl`],
  )
  db.run('INSERT INTO step_file (step_id, path) VALUES (?, ?)', [stepId, `src/${caseName}.ts`])
  db.run('INSERT INTO step_content (step_id, kind, text) VALUES (?, ?, ?)', [stepId, 'intent', `work ${caseName}`])
  db.run('INSERT INTO ingest_cursor (file, size, offset, prefix_hash) VALUES (?, 100, 100, ?)', [`${eventRoot}/${caseName}/${sessionId}.jsonl`, 'abc'])
  db.run('INSERT INTO session (id, case_name, project, started, ended, branch, title) VALUES (?, ?, ?, 1, 2, ?, ?)', [sessionId, caseName, caseName, 'main', `title ${caseName}`])
  db.run(
    `INSERT INTO task (
      id, session_id, task_id, case_name, prompt_head, started, ended, type_tag, type_reason,
      mode, outcome, finished, steps_to_finish, step_count, failed_steps, commit_count,
      edit_count, corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write,
      wall_ms, active_ms
    ) VALUES (?, ?, ?, ?, 'do work', 1, 2, 'fix', 'r', 'build', 'ok', 1, 1, 1, 0, 0, 1, 0, 0, 0, 1, 2, 0, 0, 10, 10)`,
    [taskId, sessionId, taskId, caseName],
  )
  db.run(
    `INSERT INTO judgment (step_id, judge_id, rubric_version, verdict, reason, tokens, created)
     VALUES (?, 'j1', 1, 'yes', 'ok', 10, 1)`,
    [stepId],
  )
  db.run(
    `INSERT INTO baseline_task (
      task_id, session_id, case_name, type_tag, mode, outcome, finished, corrections, loops, rework,
      mistakes, correction_conf, loop_conf, rework_conf, first5_count, wall_ms, active_ms,
      tokens_in, tokens_out, cache_read, cache_write, failure_modes
    ) VALUES (?, ?, ?, 'fix', 'build', 'ok', 1, 0, 0, 0, 0, 'low', 'low', 'low', 1, 10, 10, 1, 2, 0, 0, '')`,
    [taskId, sessionId, caseName],
  )
  db.run('INSERT INTO baseline_evidence (task_id, measure, pos, step_id, src_file, src_offset) VALUES (?, ?, 0, ?, ?, 0)', [taskId, 'loop', stepId, `${eventRoot}/${caseName}/s.jsonl`])
  db.run('INSERT INTO baseline_first_step (task_id, pos, step_id, activity_group, activity_step, tool, outcome, files, src_file, src_offset) VALUES (?, 0, ?, ?, ?, ?, ?, 1, ?, 0)', [taskId, stepId, 'build', 'run', 'Bash', 'ok', `${eventRoot}/${caseName}/s.jsonl`])
  db.run('INSERT INTO baseline_file (case_name, path, touches, agent_ms, subagent_ms, union_ms) VALUES (?, ?, 1, 10, 0, 10)', [caseName, `src/${caseName}.ts`])
  db.run('INSERT INTO baseline_file_evidence (case_name, path, pos, step_id, src_file, src_offset, duration_ms) VALUES (?, ?, 0, ?, ?, 0, 10)', [caseName, `src/${caseName}.ts`, stepId, `${eventRoot}/${caseName}/s.jsonl`])
}

function count(db: Database, table: string): number {
  return (db.query(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n
}

describe('CaseEraser', () => {
  test('plans and erases only target case across all dynamic tables and keeps protected/global tables', () => {
    const db = makeDb()
    const eventsRoot = '/tmp/events'
    seedCase(db, 'A', 'sess-a', 'step-a', 'task-a', eventsRoot)
    seedCase(db, 'B', 'sess-b', 'step-b', 'task-b', eventsRoot)
    // Also a case whose name shares prefix "A-" to verify boundary check on ingest_cursor
    seedCase(db, 'A-other', 'sess-ao', 'step-ao', 'task-ao', eventsRoot)

    // Global tables without case/session/step/task/file columns must stay untouched
    db.run("INSERT INTO judge (id, kind, name, licence, runs_where, rubric_version) VALUES ('j1', 'claude', 'haiku', 'local', 'local', 1)")
    db.run("INSERT INTO reference_curve (version, axis, mode, p10, p50, p90, n, created) VALUES ('v1', 'eff', 'build', 1, 2, 3, 10, 1)")
    db.run("INSERT INTO baseline_type (type_tag, tasks, finished_tasks, wall_ms_total, wall_ms_median, active_ms_total, active_ms_median, tokens_total, tokens_median) VALUES ('fix', 1, 1, 1, 1, 1, 1, 1, 1)")
    db.run("INSERT INTO baseline_meta (key, value) VALUES ('k', 'v')")

    // Dynamic unknown table with session_id proves no fixed table list
    db.run('CREATE TABLE custom_extra (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, note TEXT)')
    db.run("INSERT INTO custom_extra (id, session_id, note) VALUES ('c1', 'sess-a', 'a'), ('c2', 'sess-b', 'b')")

    // Protected table must never be deleted
    db.run('CREATE TABLE marked_step (id TEXT PRIMARY KEY, case_name TEXT NOT NULL, step_id TEXT NOT NULL)')
    db.run("INSERT INTO marked_step (id, case_name, step_id) VALUES ('m1', 'A', 'step-a'), ('m2', 'B', 'step-b')")

    const eraser = new CaseEraser(db, { eventsRoot })
    const plan = eraser.plan('A')

    expect(plan.counts.step).toBe(1)
    expect(plan.counts.step_file).toBe(1)
    expect(plan.counts.step_content).toBe(1)
    expect(plan.counts.ingest_cursor).toBe(1)
    expect(plan.counts.session).toBe(1)
    expect(plan.counts.task).toBe(1)
    expect(plan.counts.judgment).toBe(1)
    expect(plan.counts.baseline_task).toBe(1)
    expect(plan.counts.baseline_evidence).toBe(1)
    expect(plan.counts.baseline_first_step).toBe(1)
    expect(plan.counts.baseline_file).toBe(1)
    expect(plan.counts.baseline_file_evidence).toBe(1)
    expect(plan.counts.custom_extra).toBe(1)
    expect(plan.counts.marked_step).toBeUndefined()
    expect(plan.keptMarks).toBe(1)

    // plan made no changes
    expect(count(db, 'step')).toBe(3)

    const erased = eraser.erase('A')
    expect(erased.counts).toEqual(plan.counts)
    expect(erased.keptMarks).toBe(1)

    // Remaining rows belong to B and A-other only (custom_extra only had A and B; marked_step kept both)
    for (const table of [
      'step', 'step_file', 'step_content', 'ingest_cursor', 'session', 'task', 'judgment',
      'baseline_task', 'baseline_evidence', 'baseline_first_step', 'baseline_file',
      'baseline_file_evidence', 'marked_step',
    ]) {
      expect(count(db, table), table).toBe(2)
    }
    expect(count(db, 'custom_extra')).toBe(1)

    // Global tables untouched
    expect(count(db, 'judge')).toBe(1)
    expect(count(db, 'reference_curve')).toBe(1)
    expect(count(db, 'baseline_type')).toBe(1)
    expect(count(db, 'baseline_meta')).toBe(1)

    // Specifically confirm A-other cursor survived
    const cursors = (db.query('SELECT file FROM ingest_cursor ORDER BY file').all() as { file: string }[]).map((r) => r.file)
    expect(cursors).toEqual([
      `${eventsRoot}/A-other/sess-ao.jsonl`,
      `${eventsRoot}/B/sess-b.jsonl`,
    ])
  })

  test('deletes step last so foreign keys referencing step(id) succeed in one transaction', () => {
    const db = makeDb()
    db.run('PRAGMA foreign_keys = ON')
    db.run('CREATE TABLE step_note (id TEXT PRIMARY KEY, step_id TEXT NOT NULL REFERENCES step(id))')
    seedCase(db, 'proj', 's1', 'st1', 't1', '/ev')
    db.run("INSERT INTO step_note (id, step_id) VALUES ('n1', 'st1')")

    const res = new CaseEraser(db, { eventsRoot: '/ev' }).erase('proj')
    expect(res.counts.step_note).toBe(1)
    expect(res.counts.step).toBe(1)
    expect(count(db, 'step_note')).toBe(0)
    expect(count(db, 'step')).toBe(0)
  })

  test('returns empty counts for an unknown case', () => {
    const db = makeDb()
    seedCase(db, 'other', 's1', 'st1', 't1', '/ev')
    const eraser = new CaseEraser(db, { eventsRoot: '/ev' })
    expect(eraser.plan('missing').counts).toEqual({})
    expect(eraser.erase('missing').counts).toEqual({})
    expect(count(db, 'step')).toBe(1)
  })
})
