import { expect } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { NodeFileStore } from '../node-file-store'
import { BudgetedIngest } from '../trajectory/budgeted-ingest'
import type { Ingestor, IngestOptions, IngestReport } from '../trajectory/ingestor'
import { JsonlIngestor } from '../trajectory/jsonl-ingestor'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { FixtureWriter } from './fixture-writer'
import { ScaleGate } from './scale-gate'
import { ScaleReport, Stopwatch } from './stopwatch'

ScaleGate.test('X-03: 1M cold first import shows progress and finishes in 30 s', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tm-x03-'))
  try {
    const eventsRoot = join(dir, 'events')
    const dbPath = join(dir, 'trajectories.db')
    const statusPath = join(dir, 'ingest-status.json')
    const writer = new FixtureWriter()
    await writer.writeJsonl(eventsRoot, 1_000_000, { files: 2000, sessionSize: 20_000 })

    const files = new NodeFileStore()
    const store = new SqliteTrajectoryStore()
    store.open(dbPath)
    try {
      const inner = new JsonlIngestor(files, store, eventsRoot)
      const progressCalls: number[] = []
      const spyIngestor: Ingestor = {
        ingestAll(onProgress, options?: IngestOptions): Promise<IngestReport> {
          return inner.ingestAll((done, total, file) => {
            progressCalls.push(done)
            onProgress?.(done, total, file)
          }, options)
        },
      }
      let spawned = false
      const budgeted = new BudgetedIngest({
        ingestor: spyIngestor,
        statusPath,
        budgetMs: 30_000,
        probeMs: 3_000,
        now: () => Date.now(),
        spawnRest: () => {
          spawned = true
          return 99999
        },
        files,
        print: (line) => console.log(line),
      })
      const outcome = await budgeted.run()
      if (outcome.kind === 'background') {
        ScaleReport.record('X-03', '1M cold first import (background)', Date.now() - outcome.status.startedAt, 30_000)
        throw new Error('exceeded 30 s: the background path engaged; record in the experiments table')
      }
      ScaleReport.record('X-03', '1M cold first import (done; estimate 10000-15000 ms)', outcome.ms, 30_000)
      expect(spawned).toBe(false)
      expect(progressCalls.length).toBeGreaterThanOrEqual(50)
      for (let i = 1; i < progressCalls.length; i++) {
        expect(progressCalls[i]!).toBeGreaterThan(progressCalls[i - 1]!)
      }
      expect(store.countSteps()).toBe(1_000_000)

      const second = await Stopwatch.time(() => inner.ingestAll())
      ScaleReport.record('X-03', '1M incremental re-import', second.ms, 3000)
      expect(second.value.steps).toBe(0)
      expect(second.ms).toBeLessThan(3000)
    } finally {
      store.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 600_000)
