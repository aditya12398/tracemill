import { expect } from 'bun:test'
import { Database } from 'bun:sqlite'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import { ScopeMeasurer } from '../score/scope-measurer'
import { ScoreRunner } from '../score/score-runner'
import { SqliteGoalCheckSource } from '../score/sqlite-goal-check-source'
import { SqliteMeasureSource } from '../score/sqlite-measure-source'
import { SqliteScoreStore } from '../score/sqlite-score-store'
import { FixtureWriter } from './fixture-writer'
import { ScaleGate } from './scale-gate'
import { ScaleReport, Stopwatch } from './stopwatch'

function ensureTasksPopulated(dbPath: string): void {
  const db = new Database(dbPath)
  try {
    const count = (db.query('SELECT COUNT(*) AS n FROM task').get() as { n: number }).n
    if (count > 0) return
    db.transaction(() => {
      db.run(
        `INSERT OR IGNORE INTO session (id, case_name, project, started, ended, branch, title)
         SELECT session_id, MIN(case_name), MIN(case_name), MIN(ts), MAX(ts), '', ''
         FROM step WHERE session_id <> '' GROUP BY session_id`,
      )
      db.run(
        `INSERT OR IGNORE INTO task (
           id, session_id, task_id, case_name, prompt_head, started, ended,
           type_tag, type_reason, mode, outcome, finished, steps_to_finish,
           step_count, failed_steps, commit_count, edit_count, corrections,
           loops, rework, tokens_in, tokens_out, cache_read, cache_write,
           wall_ms, active_ms
         )
         SELECT
           session_id || '/' || task_id, session_id, task_id, MIN(case_name), '', MIN(ts), MAX(ts),
           'feature', 'synthetic', 'build',
           CASE WHEN SUM(CASE WHEN outcome = 'fail' THEN 1 ELSE 0 END) > 0 THEN 'corrected' ELSE 'committed' END,
           1, COUNT(*), COUNT(*),
           SUM(CASE WHEN outcome = 'fail' THEN 1 ELSE 0 END), 0,
           SUM(CASE WHEN tool IN ('Edit', 'Write') THEN 1 ELSE 0 END), 0,
           0, 0, SUM(tokens_in), SUM(tokens_out), SUM(cache_read), SUM(cache_write),
           MAX(ts) - MIN(ts), SUM(duration_ms)
         FROM step WHERE session_id <> '' AND task_id <> '' GROUP BY session_id, task_id`,
      )
    })()
  } finally {
    db.close()
  }
}

ScaleGate.test('X-02: 1M hotspot recompute <= 5 s', async () => {
  const writer = new FixtureWriter()
  const dbInfo = await writer.cachedDatabase(1_000_000, { files: 2000 })
  const source = new SqliteHotspotSource(dbInfo.path)
  try {
    const run = () => HotspotRanker.rank(source, 'c', 'all', 1_800_000_000_000, 20)
    const first = await Stopwatch.retryOnce(5000, run)
    const second = await Stopwatch.retryOnce(5000, run)
    ScaleReport.record('X-02', '1M hotspot recompute (run 1)', first.ms, 5000)
    ScaleReport.record('X-02', '1M hotspot recompute (run 2)', second.ms, 5000)
    expect(first.value.files.length).toBeGreaterThanOrEqual(5)
    expect(second.value.files.length).toBeGreaterThanOrEqual(5)
    expect(first.ms).toBeLessThanOrEqual(5000)
    expect(second.ms).toBeLessThanOrEqual(5000)
  } finally {
    source.close()
  }
}, 600_000)

ScaleGate.test('X-02: 1M score recompute <= 5 s', async () => {
  const writer = new FixtureWriter()
  const dbInfo = await writer.cachedDatabase(1_000_000, { files: 2000 })
  const dir = mkdtempSync(join(tmpdir(), 'tm-x02-score-'))
  const workDb = join(dir, 'trajectories.db')
  try {
    copyFileSync(dbInfo.path, workDb)
    ensureTasksPopulated(workDb)
    const source = new SqliteMeasureSource(workDb)
    const goals = new SqliteGoalCheckSource(workDb, null, 1)
    const store = new SqliteScoreStore()
    store.open(workDb)
    try {
      const lookup = { passed: () => false }
      const runner = new ScoreRunner(source, ScopeMeasurer.standard(source, lookup, goals).measures, store, {
        smallSampleBelow: 5,
        now: () => 1_800_000_000_000,
      })
      const run = () => runner.run({ kind: 'project', id: 'c' }, 'build')
      const first = await Stopwatch.retryOnce(5000, run)
      const second = await Stopwatch.retryOnce(5000, run)
      ScaleReport.record('X-02', '1M score recompute (run 1)', first.ms, 5000)
      ScaleReport.record('X-02', '1M score recompute (run 2)', second.ms, 5000)
      expect(first.value.composite).not.toBeNull()
      expect(first.value.composite!).toBeGreaterThanOrEqual(0)
      expect(first.value.composite!).toBeLessThanOrEqual(100)
      expect(second.value.composite).not.toBeNull()
      expect(first.ms).toBeLessThanOrEqual(5000)
      expect(second.ms).toBeLessThanOrEqual(5000)
    } finally {
      source.close()
      goals.close()
      store.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 600_000)

ScaleGate.test('X-02: 10M hotspot recompute (reported)', async () => {
  const writer = new FixtureWriter()
  const dbInfo = await writer.cachedDatabase(10_000_000, { files: 2000 })
  const source = new SqliteHotspotSource(dbInfo.path)
  try {
    const timed = await Stopwatch.time(() => HotspotRanker.rank(source, 'c', 'all', 1_800_000_000_000, 20))
    ScaleReport.record('X-02', '10M hotspot recompute', timed.ms, null)
    expect(timed.value.files.length).toBeGreaterThanOrEqual(5)
  } finally {
    source.close()
  }
}, 1_200_000)
