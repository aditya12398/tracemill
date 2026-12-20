export interface GrowthInput {
  rowsPerDay: number
  jsonlBytesPerRow: number
  dbBytesPerRow: number
}

export interface GrowthResult {
  bytesPerYear: number
  withinLimit: boolean
}

const YEAR_BYTE_LIMIT = 1_073_741_824
const DAY_MS = 86_400_000
const MIN_SPAN_DAYS = 7

/** Projects annual disk growth from per-row JSONL and database sizes. */
export class GrowthProjector {
  static project(i: GrowthInput): GrowthResult {
    const bytesPerYear = i.rowsPerDay * 365 * (i.jsonlBytesPerRow + i.dbBytesPerRow)
    return {
      bytesPerYear,
      withinLimit: bytesPerYear <= YEAR_BYTE_LIMIT,
    }
  }
}

/** Computes events per calendar day over [min..max] with a 7-day floor. */
export class OwnerRate {
  static fromEvents(timestamps: number[]): number {
    if (timestamps.length === 0) return 0
    let min = timestamps[0]!
    let max = timestamps[0]!
    for (const ts of timestamps) {
      if (ts < min) min = ts
      if (ts > max) max = ts
    }
    const spanDays = Math.max(MIN_SPAN_DAYS, (max - min) / DAY_MS)
    return timestamps.length / spanDays
  }
}
