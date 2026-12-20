import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface Timed<T> {
  ms: number
  value: T
}

export interface ScaleResultRow {
  row: string
  label: string
  ms: number
  limitMs: number | null
  pass: boolean
  at: string
}

const DEFAULT_CACHE_DIR = resolve(import.meta.dir, '..', '..', '.scale-cache')

/** High-resolution timer with single retry when a run misses a limit by under 10%. */
export class Stopwatch {
  static async time<T>(work: () => T | Promise<T>): Promise<Timed<T>> {
    const start = performance.now()
    const value = await work()
    return { ms: performance.now() - start, value }
  }

  static async retryOnce<T>(limitMs: number, work: () => T | Promise<T>): Promise<Timed<T>> {
    const first = await Stopwatch.time(work)
    if (first.ms > limitMs && first.ms < limitMs * 1.1) {
      return Stopwatch.time(work)
    }
    return first
  }
}

/** Prints SCALE lines and appends records to `<cacheDir>/results.json` (mode 0600). */
export class ScaleReport {
  static record(row: string, label: string, ms: number, limitMs: number | null, cacheDir = DEFAULT_CACHE_DIR): ScaleResultRow {
    const rounded = Math.round(ms)
    const pass = limitMs === null ? true : ms <= limitMs
    const entry: ScaleResultRow = {
      row,
      label,
      ms: rounded,
      limitMs,
      pass,
      at: new Date().toISOString(),
    }
    const suffix = limitMs === null ? '' : ` (limit ${limitMs})`
    console.log(`SCALE ${row} ${label} ${rounded} ms${suffix}`)
    mkdirSync(cacheDir, { recursive: true, mode: 0o700 })
    const resultsPath = join(cacheDir, 'results.json')
    let rows: ScaleResultRow[] = []
    if (existsSync(resultsPath)) {
      try {
        const parsed = JSON.parse(readFileSync(resultsPath, 'utf8'))
        if (Array.isArray(parsed)) rows = parsed as ScaleResultRow[]
      } catch {
        rows = []
      }
    }
    rows.push(entry)
    writeFileSync(resultsPath, JSON.stringify(rows, null, 2) + '\n', { mode: 0o600 })
    chmodSync(resultsPath, 0o600)
    return entry
  }
}
