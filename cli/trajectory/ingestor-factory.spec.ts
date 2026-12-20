import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { IngestorFactory } from './ingestor-factory'
import { SqliteTrajectoryStore } from './sqlite-trajectory-store'
import { ROOT, folderPath, logOf, task } from './task-fixture'

let dir = ''
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tm-fac-')) })
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

test('create returns an ingestor that fills task rows', async () => {
  const files = new MemoryFileStore()
  await files.write(folderPath('s1'), logOf(task({ task: 'T-1', prompt: 'fix the bug', edits: 1, t0: 1000 })))
  const store = new SqliteTrajectoryStore()
  store.open(join(dir, 't.db'))
  try {
    const report = await IngestorFactory.create({ files, eventsRoot: ROOT, pipelineDir: join(dir, 'pipeline') }, store).ingestAll()
    expect(report.tasks).toBe(1)
    expect(store.countTasks()).toBe(1)
    expect(store.tasksOfSession('s1')[0]!.type_tag).toBe('bugfix')
  } finally { store.close() }
})
