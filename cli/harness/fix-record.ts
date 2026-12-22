import type { FixStatus } from './harness-data'

export interface FixTransition { v: 1; fixId: string; at: number; from: FixStatus | null; to: FixStatus; round: number; note: string; gate?: { accepted: boolean; p: number; threshold: number } }
