import { Redactor } from '../../hooks/process/redactor'
import { DETECTOR_NAME, SAMPLE_SIZE, type Candidate, type SampleSet } from './hand-check-types'

const TEXT_CODE_POINTS = 200

export class SampleDrawer {
  /** evenly spaced, deterministic pick of 30 candidates, sorted by id */
  static draw(detector: string, candidates: Candidate[], at: number): SampleSet {
    if (!DETECTOR_NAME.test(detector)) throw new Error('bad detector name')
    const seen = new Set<string>()
    const unique: Candidate[] = []
    for (const candidate of candidates) {
      if (seen.has(candidate.id)) continue
      seen.add(candidate.id)
      unique.push(candidate)
    }
    if (unique.length < SAMPLE_SIZE) throw new Error(`only ${unique.length} candidates; need ${SAMPLE_SIZE}`)
    unique.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    const len = unique.length
    const items = Array.from({ length: SAMPLE_SIZE }, (_, i) => {
      const candidate = unique[Math.floor((i * len) / SAMPLE_SIZE)]
      const text = Array.from(Redactor.text(candidate.text)).slice(0, TEXT_CODE_POINTS).join('')
      return { id: candidate.id, text, predicted: candidate.predicted, expected: '' }
    })
    return { version: 1, detector, drawn_at: at, items }
  }
}
