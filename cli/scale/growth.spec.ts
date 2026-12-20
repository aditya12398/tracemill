import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { FixtureWriter } from './fixture-writer'
import { GrowthProjector, OwnerRate } from './growth-projector'
import { ScaleGate } from './scale-gate'
import { ScaleReport } from './stopwatch'

const ONE_GIB = 1_073_741_824
const DAY_MS = 86_400_000
const REF_ROWS_PER_DAY = 2_740

test('GrowthProjector: exactly 1 GiB is within limit; 1 byte more is not', () => {
  const exact = GrowthProjector.project({ rowsPerDay: 1, jsonlBytesPerRow: ONE_GIB / 365, dbBytesPerRow: 0 })
  expect(exact.bytesPerYear).toBeCloseTo(ONE_GIB, 5)
  expect(exact.withinLimit).toBe(true)

  const over = GrowthProjector.project({ rowsPerDay: 1, jsonlBytesPerRow: (ONE_GIB + 1) / 365, dbBytesPerRow: 0 })
  expect(over.bytesPerYear).toBeGreaterThan(ONE_GIB)
  expect(over.withinLimit).toBe(false)
})

test('OwnerRate.fromEvents: 0 when empty, 7-day floor within one day, 1000/day over 30 days', () => {
  expect(OwnerRate.fromEvents([])).toBe(0)
  const oneDay = Array.from({ length: 70 }, (_, i) => 1_700_000_000_000 + i * 1000)
  expect(OwnerRate.fromEvents(oneDay)).toBe(10)
  const thirtyDays = Array.from({ length: 30_000 }, (_, i) => 1_700_000_000_000 + (i / 30_000) * 30 * DAY_MS)
  expect(OwnerRate.fromEvents(thirtyDays)).toBeCloseTo(1000, 1)
})

function ownerTimestamps(eventsRoot: string): number[] {
  if (!existsSync(eventsRoot)) return []
  const ts: number[] = []
  for (const folder of readdirSync(eventsRoot)) {
    const dir = join(eventsRoot, folder)
    if (!statSync(dir).isDirectory()) continue
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.jsonl')) continue
      for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
        if (!line) continue
        try {
          const parsed = JSON.parse(line) as { ts?: unknown }
          if (typeof parsed.ts === 'number') ts.push(parsed.ts)
        } catch {
          // ignore malformed line
        }
      }
    }
  }
  return ts
}

ScaleGate.test('X-05: 1M fixture projects under 1 GB a year', async () => {
  const writer = new FixtureWriter()
  const dbInfo = await writer.cachedDatabase(1_000_000, { files: 2000 })
  const dbBytes = FixtureWriter.dbBytes(dbInfo.path)
  const dbBytesPerRow = dbBytes / 1_000_000

  const tmpRoot = join(FixtureWriter.defaultCacheDir(), 'growth-jsonl-1m')
  const jsonlInfo = await writer.writeJsonl(tmpRoot, 1_000_000, { files: 2000 })
  const jsonlBytesPerRow = jsonlInfo.bytes / 1_000_000

  const ownerRate = OwnerRate.fromEvents(ownerTimestamps(join(homedir(), '.claude', 'pipeline', 'events')))
  const rowsPerDay = Math.max(ownerRate, REF_ROWS_PER_DAY)
  const result = GrowthProjector.project({ rowsPerDay, jsonlBytesPerRow, dbBytesPerRow })
  const mbPerYear = result.bytesPerYear / (1024 * 1024)
  console.log(`GROWTH ownerRate=${ownerRate.toFixed(1)}/d usedRate=${rowsPerDay.toFixed(1)}/d jsonl=${jsonlBytesPerRow.toFixed(1)}B/row db=${dbBytesPerRow.toFixed(1)}B/row year=${mbPerYear.toFixed(1)}MB`)
  ScaleReport.record('X-05', '1M yearly growth', Math.round(mbPerYear), 1024)
  expect(result.withinLimit).toBe(true)
}, 1_200_000)
