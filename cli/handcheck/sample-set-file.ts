import { DETECTOR_NAME, type SampleItem, type SampleSet } from './hand-check-types'

export class SampleSetFile {
  static serialize(set: SampleSet): string {
    return JSON.stringify(set, null, 2) + '\n'
  }

  static parse(text: string): SampleSet {
    let raw: any
    try {
      raw = JSON.parse(text)
    } catch {
      throw new Error('sample file is not valid JSON')
    }
    if (raw === null || typeof raw !== 'object' || raw.version !== 1) throw new Error('sample file has an unknown version')
    if (typeof raw.detector !== 'string') throw new Error('sample file has no detector')
    if (!DETECTOR_NAME.test(raw.detector)) throw new Error('bad detector name')
    if (typeof raw.drawn_at !== 'number' || !Number.isFinite(raw.drawn_at)) throw new Error('sample file has no drawn_at')
    if (!Array.isArray(raw.items)) throw new Error('sample file has no items')
    const items: SampleItem[] = raw.items.map((item: any, i: number) => {
      if (
        item === null || typeof item !== 'object' ||
        typeof item.id !== 'string' || typeof item.text !== 'string' ||
        typeof item.predicted !== 'string' || typeof item.expected !== 'string'
      ) throw new Error(`sample item ${i} is malformed`)
      return { id: item.id, text: item.text, predicted: item.predicted, expected: item.expected }
    })
    return { version: 1, detector: raw.detector, drawn_at: raw.drawn_at, items }
  }
}
