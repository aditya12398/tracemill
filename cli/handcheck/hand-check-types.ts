export type Verdict = 'pass' | 'low_confidence'

/** one sampled item. predicted: what the detector said ('' never; use 'none' for "not flagged"). expected: what the user says is right ('' until marked). */
export interface SampleItem { id: string; text: string; predicted: string; expected: string }

export interface SampleSet { version: 1; detector: string; drawn_at: number; items: SampleItem[] }

export interface Candidate { id: string; text: string; predicted: string }

export interface HandCheckResult {
  detector: string
  at: number            // epoch ms
  n: number             // always 30
  correct: number
  precision: number     // 0..1
  wilson_lower: number  // 0..1
  z: number
  verdict: Verdict
}

export const SAMPLE_SIZE = 30
export const MIN_PRECISION = 0.9
export const MIN_WILSON_LOWER = 0.8

/** detector names: lower case, digits, colon, underscore, dash; 1 to 40 chars */
export const DETECTOR_NAME = /^[a-z0-9:_-]{1,40}$/
