import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  statfsSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { EventLine } from '../../hooks/process/event'
import { ForwardMigrator } from '../trajectory/forward-migrator'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { StepMapper } from '../trajectory/step-mapper'
import type { StepRow } from '../trajectory/step-row'
import { SyntheticEvents, type SyntheticOptions } from './synthetic-events'

export interface FixtureInfo {
  path: string
  events: number
  bytes: number
  ms: number
}

interface CacheMeta {
  n: number
  seed: number
  files: number
  schemaVersion: number
  generator: number
}

const GENERATOR_VERSION = 1
const JSONL_BATCH = 50_000
const DB_BATCH = 5_000
const JSONL_BYTES_ESTIMATE = 600
const DB_BYTES_ESTIMATE = 150
const DIR_MODE = 0o700
const FILE_MODE = 0o600
const DEFAULT_CACHE_DIR = resolve(import.meta.dir, '..', '..', '.scale-cache')

/** Writes deterministic synthetic JSONL trees and cached SQLite trajectory databases. */
export class FixtureWriter {
  constructor(private readonly cacheDir: string = DEFAULT_CACHE_DIR) {}

  static defaultCacheDir(): string {
    return DEFAULT_CACHE_DIR
  }

  static requireFree(path: string, bytes: number): void {
    let target = resolve(path)
    while (!existsSync(target)) {
      const parent = dirname(target)
      if (parent === target) break
      target = parent
    }
    const stat = statfsSync(target)
    const free = Number(stat.bavail) * Number(stat.bsize)
    if (free < bytes) {
      throw new Error(`scale fixtures need ${(bytes / 1e9).toFixed(1)} GB free`)
    }
  }

  static dbBytes(dbPath: string): number {
    let total = 0
    for (const file of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
      if (existsSync(file)) total += statSync(file).size
    }
    return total
  }

  async writeJsonl(eventsRoot: string, n: number, options: SyntheticOptions = {}): Promise<FixtureInfo> {
    FixtureWriter.requireFree(eventsRoot, n * JSONL_BYTES_ESTIMATE)
    const caseName = options.caseName ?? 'c'
    const caseDir = join(eventsRoot, caseName)
    rmSync(caseDir, { recursive: true, force: true })
    mkdirSync(caseDir, { recursive: true, mode: DIR_MODE })

    const start = performance.now()
    let totalBytes = 0
    let batchCount = 0
    const buffers = new Map<string, string[]>()

    const flush = (): void => {
      for (const [sessionId, lines] of buffers) {
        if (lines.length === 0) continue
        const filePath = join(caseDir, `${sessionId}.jsonl`)
        const text = lines.join('\n') + '\n'
        appendFileSync(filePath, text, { encoding: 'utf8', mode: FILE_MODE })
        chmodSync(filePath, FILE_MODE)
        totalBytes += Buffer.byteLength(text, 'utf8')
      }
      buffers.clear()
      batchCount = 0
    }

    for (const event of SyntheticEvents.stream(n, options)) {
      let bucket = buffers.get(event.session_id)
      if (!bucket) {
        bucket = []
        buffers.set(event.session_id, bucket)
      }
      bucket.push(EventLine.serialize(event))
      batchCount++
      if (batchCount >= JSONL_BATCH) flush()
    }
    flush()

    return { path: caseDir, events: n, bytes: totalBytes, ms: performance.now() - start }
  }

  async cachedDatabase(n: number, options: SyntheticOptions = {}): Promise<FixtureInfo> {
    const seed = options.seed ?? 7
    const files = options.files ?? 1
    const caseName = options.caseName ?? 'c'
    const dbPath = join(this.cacheDir, `steps-${n}-${seed}-${files}.db`)
    const metaPath = `${dbPath}.meta.json`
    const expected: CacheMeta = {
      n,
      seed,
      files,
      schemaVersion: ForwardMigrator.latest(),
      generator: GENERATOR_VERSION,
    }

    if (existsSync(dbPath) && existsSync(metaPath) && FixtureWriter.metaMatches(metaPath, expected)) {
      return { path: dbPath, events: n, bytes: FixtureWriter.dbBytes(dbPath), ms: 0 }
    }

    FixtureWriter.requireFree(this.cacheDir, n * DB_BYTES_ESTIMATE)
    mkdirSync(this.cacheDir, { recursive: true, mode: DIR_MODE })
    for (const stale of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`, metaPath]) {
      if (existsSync(stale)) rmSync(stale, { force: true })
    }

    const start = performance.now()
    const store = new SqliteTrajectoryStore()
    store.open(dbPath)
    try {
      let batch: StepRow[] = []
      for (const event of SyntheticEvents.stream(n, options)) {
        batch.push(StepMapper.fromEvent(event, `${caseName}/${event.session_id}.jsonl`, 0))
        if (batch.length >= DB_BATCH) {
          const current = batch
          store.transaction(() => store.upsertSteps(current))
          batch = []
        }
      }
      if (batch.length > 0) {
        const finalBatch = batch
        store.transaction(() => store.upsertSteps(finalBatch))
      }
    } finally {
      store.close()
    }

    writeFileSync(metaPath, JSON.stringify(expected, null, 2) + '\n', { mode: FILE_MODE })
    chmodSync(metaPath, FILE_MODE)
    return { path: dbPath, events: n, bytes: FixtureWriter.dbBytes(dbPath), ms: performance.now() - start }
  }

  private static metaMatches(metaPath: string, expected: CacheMeta): boolean {
    try {
      const actual = JSON.parse(readFileSync(metaPath, 'utf8')) as Partial<CacheMeta>
      return (
        actual.n === expected.n &&
        actual.seed === expected.seed &&
        actual.files === expected.files &&
        actual.schemaVersion === expected.schemaVersion &&
        actual.generator === expected.generator
      )
    } catch {
      return false
    }
  }
}
