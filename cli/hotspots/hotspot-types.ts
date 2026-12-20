export const MIN_SESSIONS = 3
export const MIN_TOUCHES = 5
export const EVIDENCE_MAX = 20
export const WINDOW_DAYS = 30
export type HotspotWindow = 'all' | '30d'

export interface SignalCount { count: number; evidence: string[] } // evidence: 'step:<id>', at most 20

export interface FileBreakdown {
  loops: SignalCount
  rework: SignalCount
  failedTests: SignalCount
  toolErrors: SignalCount
  corrections: SignalCount
  reverts: SignalCount
  edits: { total: number; churn: number; evidence: string[] } // churn = edits beyond the first, per session
  testOutcome: { last: 'pass' | 'fail' | 'none'; evidence: string[] }
}

export interface FileHotspot {
  path: string
  touches: number
  sessions: number
  troubleEvents: number
  perTouch: number // troubleEvents / touches, rounded to 4 decimals
  lowConfidence: boolean // sessions < 3 or touches < 5
  rank: number | null // 1-based among non-low-confidence files; null when low confidence
  agentTimeMs: number // sum of duration_ms of steps touching the file
  tokens: number // sum of tokens_in + tokens_out
  breakdown: FileBreakdown
}

export interface HotspotReport {
  case_name: string
  window: HotspotWindow
  generatedAt: number
  totalFiles: number
  rankedFiles: number
  files: FileHotspot[] // ranked first, then low-confidence files by troubleEvents descending
  signalsMissing: string[] // for example ['corrections']
}

export interface FileTally { touches: number; troubleEvents: number; ms: number; tokens: number; breakdown: FileBreakdown }
export interface SessionTally { sessionId: string; files: Map<string, FileTally> }

export interface StabilityResult {
  resamples: number
  meanOverlap: number
  minOverlap: number
  passed: boolean
  topFull: string[]
  reason: string | null
}
